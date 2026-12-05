import { noopLogger, publishOutboxJob } from "@atlas/infra";
import { describe, expect, it, vi } from "vitest";
import { createOutboxSweepHandler } from "../../../src/modules/fan-out/handler.js";
import type { OutboxSweepResult } from "../../../src/modules/fan-out/sweeper.js";

function run(result: Partial<OutboxSweepResult>, sent: string | null = "job") {
  const queue = { send: vi.fn(async () => sent) };
  const logger = { ...noopLogger, warn: vi.fn() };
  const sweepBatch = vi.fn(async () => ({
    publishedCount: 0,
    deliveriesCreated: 0n,
    batchFull: false,
    ...result,
  }));
  const handler = createOutboxSweepHandler({ sweeper: { sweepBatch }, queue });
  const done = handler(
    { version: 1 },
    { id: "job", attempt: 0, signal: new AbortController().signal, logger },
  );

  return { done, queue, logger };
}

describe("outbox sweep handler", () => {
  it("stays quiet when the event bus delivered everything", async () => {
    const t = run({});

    await t.done;
    expect(t.logger.warn).not.toHaveBeenCalled();
    expect(t.queue.send).not.toHaveBeenCalled();
  });

  it("warns about every event it had to sweep", async () => {
    const t = run({ publishedCount: 3, deliveriesCreated: 2n });

    await t.done;
    expect(t.logger.warn).toHaveBeenCalledWith(
      { publishedCount: 3, deliveriesCreated: "2" },
      expect.any(String),
    );
  });

  it("sweeps again at once after a full batch", async () => {
    const t = run({ publishedCount: 100, batchFull: true });

    await t.done;
    expect(t.queue.send).toHaveBeenCalledWith(publishOutboxJob, { version: 1 });
  });

  it("fails the run when the next sweep cannot be scheduled", async () => {
    await expect(run({ publishedCount: 100, batchFull: true }, null).done).rejects.toThrow(
      publishOutboxJob.name,
    );
  });
});
