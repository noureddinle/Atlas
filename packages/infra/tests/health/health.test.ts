import { describe, expect, it } from "vitest";
import { HealthRegistry, readinessCheck } from "../../src/health/health.js";
import { sleep } from "../../src/shared/time.js";

const up = (name: string, critical = true) => ({ name, critical, check: async () => {} });
const down = (name: string, critical = true) => ({
  name,
  critical,
  check: async () => {
    throw Object.assign(new Error("connect db.internal:5432 user=payments"), {
      code: "ECONNREFUSED",
    });
  },
});

describe("HealthRegistry", () => {
  it("is ok when everything is up", async () => {
    const report = await new HealthRegistry()
      .register(up("db"))
      .register(up("redis", false))
      .report();
    expect(report.status).toBe("ok");
    expect(report.checks.db?.status).toBe("up");
  });

  it("is degraded when only a non-critical check fails", async () => {
    const report = await new HealthRegistry()
      .register(up("db"))
      .register(down("redis", false))
      .report();
    expect(report.status).toBe("degraded");
  });

  it("is down when a critical check fails", async () => {
    const report = await new HealthRegistry()
      .register(down("db"))
      .register(up("redis", false))
      .report();
    expect(report.status).toBe("down");
  });

  it("exposes only approved codes when exposeErrors is enabled", async () => {
    const hidden = await new HealthRegistry().register(down("db")).report();
    expect(hidden.checks.db).not.toHaveProperty("error");
    const shown = await new HealthRegistry({ exposeErrors: true }).register(down("db")).report();
    expect(shown.checks.db?.error).toBe("ECONNREFUSED");
    expect(JSON.stringify(shown)).not.toContain("db.internal");
    expect(JSON.stringify(shown)).not.toContain("payments");
  });

  it("times out hanging checks and aborts their signal", async () => {
    let aborted = false;
    const registry = new HealthRegistry().register({
      name: "hang",
      timeoutMs: 30,
      check: async (signal) => {
        signal.addEventListener("abort", () => {
          aborted = true;
        });
        await sleep(5_000);
      },
    });
    const started = Date.now();
    const report = await registry.report();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(report.status).toBe("down");
    expect(aborted).toBe(true);
  });

  it("readinessCheck is down unless the process accepts work", async () => {
    const state = { acceptingWork: false };
    const registry = new HealthRegistry().register(readinessCheck(state));
    expect((await registry.report()).status).toBe("down");
    state.acceptingWork = true;
    expect((await registry.report()).status).toBe("ok");
  });
});
