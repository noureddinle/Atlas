import type { Clock } from "../../src/shared/time.js";

export class FakeClock implements Clock {
  #now: number;
  constructor(start = 1_700_000_000_000) {
    this.#now = start;
  }
  now(): number {
    return this.#now;
  }
  advance(ms: number): void {
    this.#now += ms;
  }
}

/** Polls `check` until it returns a truthy value or `timeoutMs` passes. */
export async function eventually<T>(
  check: () => Promise<T> | T,
  timeoutMs = 10_000,
  intervalMs = 50,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `Condition not met within ${timeoutMs}ms${lastError ? `: ${String(lastError)}` : ""}`,
  );
}

export interface RecordedLog {
  level: string;
  msg: string;
  obj: Record<string, unknown>;
}

export function recordingLogger(): {
  logs: RecordedLog[];
  logger: import("../../src/shared/logger.js").Logger;
} {
  const logs: RecordedLog[] = [];
  const at = (level: string) => (obj: Record<string, unknown>, msg: string) => {
    logs.push({ level, msg, obj });
  };
  return {
    logs,
    logger: { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") },
  };
}
