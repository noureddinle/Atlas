import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { errorDiagnostic } from "../shared/logger.js";
import { type Clock, systemClock } from "../shared/time.js";

export type HealthStatus = "ok" | "degraded" | "down";

export interface HealthCheck {
  readonly name: string;
  /** Resolve when healthy, throw when not. Honour `signal`: it aborts at the timeout. */
  check(signal: AbortSignal): Promise<void>;
  /**
   * A failing critical check makes the service `down` (not ready). A failing
   * non-critical one only makes it `degraded`: Redis being down should slow the
   * API (no shared cache), not take it out of the load balancer.
   * @default true
   */
  readonly critical?: boolean;
  /** @default 2000 */
  readonly timeoutMs?: number;
}

export interface CheckOutcome {
  readonly status: "up" | "down";
  readonly critical: boolean;
  readonly latencyMs: number;
  /** Present only when `exposeErrors` is on; health endpoints are often public. */
  readonly error?: string;
}

export interface HealthReport {
  readonly status: HealthStatus;
  readonly checks: Readonly<Record<string, CheckOutcome>>;
}

export interface HealthRegistryOptions {
  /**
   * Include approved error codes or generic categories. Raw driver messages
   * remain private even when enabled.
   * @default false
   */
  exposeErrors?: boolean;
  clock?: Clock;
}

/**
 * Readiness checks for `/health/ready`. Liveness (`/health/live`) should not
 * use this: a process that can answer HTTP is alive even when its database is
 * not, and restarting it would not fix the database.
 */
export class HealthRegistry {
  readonly #checks = new Map<string, HealthCheck>();
  readonly #exposeErrors: boolean;
  readonly #clock: Clock;

  constructor(options: HealthRegistryOptions = {}) {
    this.#exposeErrors = options.exposeErrors ?? false;
    this.#clock = options.clock ?? systemClock;
  }

  register(check: HealthCheck): this {
    assertArgument(check.name.trim().length > 0, "health check name is required");
    if (check.timeoutMs !== undefined) {
      assertPositiveInteger(check.timeoutMs, "timeoutMs");
    }
    if (this.#checks.has(check.name)) {
      throw new InfraError(
        "invalid_argument",
        `Health check "${check.name}" is already registered`,
      );
    }
    this.#checks.set(check.name, check);
    return this;
  }

  /** Runs every check in parallel; each one is bounded by its own timeout. */
  async report(): Promise<HealthReport> {
    const entries = await Promise.all(
      [...this.#checks.values()].map(
        async (check) => [check.name, await this.#run(check)] as const,
      ),
    );
    const checks = Object.fromEntries(entries);
    let status: HealthStatus = "ok";
    for (const outcome of Object.values(checks)) {
      if (outcome.status === "down") {
        if (outcome.critical) {
          status = "down";
          break;
        }
        status = "degraded";
      }
    }
    return { status, checks };
  }

  async #run(check: HealthCheck): Promise<CheckOutcome> {
    const critical = check.critical ?? true;
    const timeoutMs = check.timeoutMs ?? 2_000;
    const controller = new AbortController();
    const startedAt = this.#clock.now();
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        check.check(controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new InfraError("timeout", `timed out after ${timeoutMs}ms`));
          }, timeoutMs);
        }),
      ]);
      return { status: "up", critical, latencyMs: this.#clock.now() - startedAt };
    } catch (error) {
      const diagnostic = errorDiagnostic(error);
      return {
        status: "down",
        critical,
        latencyMs: this.#clock.now() - startedAt,
        ...(this.#exposeErrors ? { error: diagnostic.code ?? diagnostic.name } : {}),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Reports `down` while the process is starting or draining, so traffic moves away first. */
export function readinessCheck(state: { readonly acceptingWork: boolean }): HealthCheck {
  return {
    name: "readiness",
    critical: true,
    check: async () => {
      if (!state.acceptingWork) {
        throw new InfraError("shutdown_in_progress", "not accepting work");
      }
    },
  };
}
