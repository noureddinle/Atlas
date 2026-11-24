import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { type JobContext, noopLogger } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createIdempotencyPruningHandler } from "../../../src/modules/idempotency/index.js";

const mocks = vi.hoisted(() => ({
  pruneIdempotencyKeys: vi.fn(),
  withTransaction: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...mocks,
}));

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const info = vi.fn();
let controller: AbortController;
let trace: string[];

function run() {
  const context: JobContext = {
    id: "idempotency-cleanup-job",
    attempt: 0,
    signal: controller.signal,
    logger: { ...noopLogger, info },
  };
  return createIdempotencyPruningHandler({ db })({ version: 1 }, context);
}

beforeEach(() => {
  vi.resetAllMocks();
  trace = [];
  controller = new AbortController();
  mocks.withTransaction.mockImplementation(
    async (_db, work: (transaction: DatabaseTransaction) => Promise<unknown>) => {
      trace.push("begin");
      try {
        const result = await work(trx);
        trace.push("commit");
        return result;
      } catch (error) {
        trace.push("rollback");
        throw error;
      }
    },
  );
  mocks.pruneIdempotencyKeys.mockImplementation(async () => {
    trace.push("prune");
    return 3n;
  });
  info.mockImplementation(() => {
    trace.push("log");
  });
});

describe("idempotency cleanup handler", () => {
  it("prunes a bounded batch in one transaction and logs only after it commits", async () => {
    await run();
    expect(mocks.withTransaction).toHaveBeenCalledExactlyOnceWith(db, expect.any(Function));
    expect(mocks.pruneIdempotencyKeys).toHaveBeenCalledExactlyOnceWith(trx, { limit: 1_000 });
    expect(trace).toEqual(["begin", "prune", "commit", "log"]);
    expect(info).toHaveBeenCalledExactlyOnceWith(
      { deletedCount: 3 },
      "Idempotency cleanup batch processed",
    );
  });

  it("finishes an empty batch without logging activity", async () => {
    mocks.pruneIdempotencyKeys.mockResolvedValue(0n);
    await run();
    expect(mocks.pruneIdempotencyKeys).toHaveBeenCalledTimes(1);
    expect(trace).toEqual(["begin", "commit"]);
    expect(info).not.toHaveBeenCalled();
  });

  it("stops after one full batch and leaves further work for the next scheduled run", async () => {
    mocks.pruneIdempotencyKeys.mockResolvedValue(1_000n);
    await run();
    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.pruneIdempotencyKeys).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith({ deletedCount: 1_000 }, expect.any(String));
  });

  it("propagates database failures for retry without reporting success", async () => {
    const error = new Error("Pruning failed");
    mocks.pruneIdempotencyKeys.mockRejectedValue(error);
    await expect(run()).rejects.toBe(error);
    expect(trace).toEqual(["begin", "rollback"]);
    expect(info).not.toHaveBeenCalled();
  });

  it("does not report success if committing the deletion fails", async () => {
    const error = new Error("Commit failed");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (transaction: DatabaseTransaction) => Promise<unknown>) => {
        await work(trx);
        throw error;
      },
    );
    await expect(run()).rejects.toBe(error);
    expect(mocks.pruneIdempotencyKeys).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });

  it("honors cancellation before opening a transaction", async () => {
    const error = new Error("Worker stopping");
    controller.abort(error);
    await expect(run()).rejects.toBe(error);
    expect(mocks.withTransaction).not.toHaveBeenCalled();
    expect(mocks.pruneIdempotencyKeys).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it("honors cancellation while waiting to acquire a transaction", async () => {
    const error = new Error("Worker stopping");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (transaction: DatabaseTransaction) => Promise<unknown>) => {
        controller.abort(error);
        return work(trx);
      },
    );
    await expect(run()).rejects.toBe(error);
    expect(mocks.pruneIdempotencyKeys).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it("throws inside the transaction when canceled during pruning so it can roll back", async () => {
    const error = new Error("Worker stopping");
    mocks.pruneIdempotencyKeys.mockImplementationOnce(async () => {
      controller.abort(error);
      return 5n;
    });
    await expect(run()).rejects.toBe(error);
    expect(trace).toEqual(["begin", "rollback"]);
    expect(info).not.toHaveBeenCalled();
  });

  it("honors cancellation after commit without reporting a completed job", async () => {
    const error = new Error("Worker stopping");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (transaction: DatabaseTransaction) => Promise<unknown>) => {
        const result = await work(trx);
        trace.push("commit");
        controller.abort(error);
        return result;
      },
    );
    await expect(run()).rejects.toBe(error);
    expect(trace).toEqual(["prune", "commit"]);
    expect(info).not.toHaveBeenCalled();
  });
});
