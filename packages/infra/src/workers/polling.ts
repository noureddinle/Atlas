import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";
import { computeBackoff, sleep } from "../shared/time.js";

export interface TickContext {
  /** Aborts when the worker stops. Finish or hand back the current item, then return. */
  readonly signal: AbortSignal;
  /** How many items to claim in this tick. */
  readonly limit: number;
}

export interface PollingWorkerOptions {
  /** Used in logs and as the application resource name. */
  name: string;
  /**
   * Claims up to `limit` items, processes them and returns how many it
   * claimed. Claim with `FOR UPDATE SKIP LOCKED` (or a lease) so parallel
   * runners and other instances never take the same row.
   *
   * Two shapes fit, matching the repositories in `@software/db`:
   * - lock held: open a transaction, claim, process, mark done, commit
   *   (outbox events, payment provider callbacks);
   * - lease: claim and commit, process outside the transaction, record the
   *   outcome with the claim token (webhook deliveries).
   *
   * Throw only for failures of the tick itself (the database is down). Record
   * per-item failures in the item's own row, with its retry schedule.
   */
  tick(context: TickContext): Promise<number>;
  /** @default 10 */
  batchSize?: number;
  /** Parallel runners in this process. @default 1 */
  concurrency?: number;
  /** First wait after an empty tick. @default 250 */
  idleDelayMs?: number;
  /** Empty ticks double the wait up to this. @default 5000 */
  maxIdleDelayMs?: number;
  /** Base and cap for the backoff after a failed tick. @default 1000 / 30000 */
  errorBaseDelayMs?: number;
  errorMaxDelayMs?: number;
  logger?: Logger;
  random?: () => number;
}

export interface PollingWorkerStats {
  readonly ticks: number;
  readonly items: number;
  readonly failures: number;
  readonly consecutiveFailures: number;
}

/**
 * Runs `tick` in a loop: again at once while batches come back full, slower
 * and slower while they come back empty, with jittered backoff after errors.
 * `wake()` cuts an idle wait short, e.g. from a LISTEN/NOTIFY handler.
 */
export class PollingWorker {
  readonly name: string;
  readonly #tick: PollingWorkerOptions["tick"];
  readonly #batchSize: number;
  readonly #concurrency: number;
  readonly #idleDelayMs: number;
  readonly #maxIdleDelayMs: number;
  readonly #errorBaseDelayMs: number;
  readonly #errorMaxDelayMs: number;
  readonly #logger: Logger;
  readonly #random: () => number;
  #controller: AbortController | undefined;
  #runners: Promise<void>[] = [];
  #wakers = new Set<() => void>();
  #stats = { ticks: 0, items: 0, failures: 0, consecutiveFailures: 0 };

  constructor(options: PollingWorkerOptions) {
    assertArgument(options.name.trim().length > 0, "worker name is required");
    this.name = options.name;
    this.#tick = options.tick;
    this.#batchSize = options.batchSize ?? 10;
    this.#concurrency = options.concurrency ?? 1;
    this.#idleDelayMs = options.idleDelayMs ?? 250;
    this.#maxIdleDelayMs = options.maxIdleDelayMs ?? 5_000;
    this.#errorBaseDelayMs = options.errorBaseDelayMs ?? 1_000;
    this.#errorMaxDelayMs = options.errorMaxDelayMs ?? 30_000;
    assertPositiveInteger(this.#batchSize, "batchSize");
    assertPositiveInteger(this.#concurrency, "concurrency");
    assertPositiveInteger(this.#idleDelayMs, "idleDelayMs");
    assertPositiveInteger(this.#errorBaseDelayMs, "errorBaseDelayMs");
    assertArgument(
      this.#maxIdleDelayMs >= this.#idleDelayMs,
      "maxIdleDelayMs must be >= idleDelayMs",
    );
    assertArgument(
      this.#errorMaxDelayMs >= this.#errorBaseDelayMs,
      "errorMaxDelayMs must be >= errorBaseDelayMs",
    );
    this.#logger = childLogger(options.logger ?? noopLogger, { worker: options.name });
    this.#random = options.random ?? Math.random;
  }

  get running(): boolean {
    return this.#controller !== undefined && !this.#controller.signal.aborted;
  }

  get stats(): PollingWorkerStats {
    return { ...this.#stats };
  }

  async start(): Promise<void> {
    if (this.#controller) {
      throw new InfraError("invalid_state", `Worker "${this.name}" already started`);
    }
    const controller = new AbortController();
    this.#controller = controller;
    this.#runners = Array.from({ length: this.#concurrency }, (_, index) =>
      this.#run(index, controller.signal),
    );
    this.#logger.info(
      { concurrency: this.#concurrency, batchSize: this.#batchSize },
      "worker started",
    );
  }

  /** Aborts the loop and waits for in-flight ticks to return. Bound it with the application shutdown timeout. */
  async stop(): Promise<void> {
    const controller = this.#controller;
    if (!controller || controller.signal.aborted) {
      await Promise.all(this.#runners);
      return;
    }
    controller.abort(new InfraError("shutdown_in_progress", `Worker "${this.name}" is stopping`));
    this.wake();
    await Promise.all(this.#runners);
    this.#logger.info({ ...this.#stats }, "worker stopped");
  }

  /** Ends current idle waits so runners poll right away. Safe to call often. */
  wake(): void {
    for (const wake of this.#wakers) {
      wake();
    }
  }

  async #run(runner: number, signal: AbortSignal): Promise<void> {
    let idleStreak = 0;
    while (!signal.aborted) {
      let delay: number;
      try {
        const claimed = await this.#tick({ signal, limit: this.#batchSize });
        assertArgument(
          Number.isSafeInteger(claimed) && claimed >= 0,
          `tick of "${this.name}" must return a non-negative integer`,
        );
        this.#stats.ticks += 1;
        this.#stats.items += claimed;
        this.#stats.consecutiveFailures = 0;
        if (claimed >= this.#batchSize) {
          idleStreak = 0;
          continue;
        }
        if (claimed > 0) {
          idleStreak = 0;
          delay = this.#idleDelayMs;
        } else {
          delay = Math.min(this.#maxIdleDelayMs, this.#idleDelayMs * 2 ** Math.min(idleStreak, 20));
          idleStreak += 1;
        }
      } catch (error) {
        if (signal.aborted) {
          break;
        }
        this.#stats.failures += 1;
        const attempt = this.#stats.consecutiveFailures;
        this.#stats.consecutiveFailures += 1;
        delay = Math.max(
          1,
          computeBackoff({
            attempt,
            baseMs: this.#errorBaseDelayMs,
            maxMs: this.#errorMaxDelayMs,
            jitter: "equal",
            random: this.#random,
          }),
        );
        this.#logger.error(
          { runner, delayMs: delay, attempt, ...errorFields(error) },
          "tick failed",
        );
      }
      await this.#wait(delay, signal);
    }
  }

  /** Sleeps for `ms` unless woken or aborted first. Never rejects. */
  async #wait(ms: number, signal: AbortSignal): Promise<void> {
    const waker = new AbortController();
    const wake = (): void => waker.abort();
    this.#wakers.add(wake);
    const onAbort = (): void => waker.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      await sleep(ms, waker.signal);
    } catch {
      // Woken or stopping: either way, return to the loop.
    } finally {
      this.#wakers.delete(wake);
      signal.removeEventListener("abort", onAbort);
    }
  }
}
