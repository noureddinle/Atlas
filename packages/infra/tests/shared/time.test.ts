import { describe, expect, it } from "vitest";
import { InfraError } from "../../src/shared/errors.js";
import { computeBackoff, sleep, withTimeout } from "../../src/shared/time.js";

describe("computeBackoff", () => {
  it("grows exponentially and caps at maxMs", () => {
    const delays = [0, 1, 2, 3, 10].map((attempt) =>
      computeBackoff({ attempt, baseMs: 100, maxMs: 1_000, jitter: "none" }),
    );
    expect(delays).toEqual([100, 200, 400, 800, 1_000]);
  });

  it("full jitter stays within [0, delay] and equal jitter within [delay/2, delay]", () => {
    expect(computeBackoff({ attempt: 2, baseMs: 100, maxMs: 10_000, random: () => 0 })).toBe(0);
    expect(computeBackoff({ attempt: 2, baseMs: 100, maxMs: 10_000, random: () => 0.999 })).toBe(
      399,
    );
    expect(
      computeBackoff({ attempt: 2, baseMs: 100, maxMs: 10_000, jitter: "equal", random: () => 0 }),
    ).toBe(200);
  });

  it("stays finite for absurd attempt counts", () => {
    expect(computeBackoff({ attempt: 10_000, baseMs: 1, maxMs: 5_000, jitter: "none" })).toBe(
      5_000,
    );
  });

  it("rejects invalid input", () => {
    expect(() => computeBackoff({ attempt: -1, baseMs: 1, maxMs: 2 })).toThrow(InfraError);
    expect(() => computeBackoff({ attempt: 0, baseMs: 10, maxMs: 5 })).toThrow(/maxMs/);
  });
});

describe("sleep and withTimeout", () => {
  it("sleep rejects as soon as the signal aborts", async () => {
    const controller = new AbortController();
    const started = Date.now();
    const pending = sleep(5_000, controller.signal);
    controller.abort(new Error("stop"));
    await expect(pending).rejects.toThrow("stop");
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("withTimeout rejects slow promises with a timeout error", async () => {
    await expect(withTimeout(sleep(1_000), 20, "slow thing")).rejects.toMatchObject({
      code: "timeout",
    });
    await expect(withTimeout(Promise.resolve(7), 1_000, "fast thing")).resolves.toBe(7);
  });
});
