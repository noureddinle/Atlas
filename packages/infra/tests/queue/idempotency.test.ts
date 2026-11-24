import { describe, expect, it } from "vitest";
import { pruneIdempotencyKeysJob } from "../../src/index.js";
import { parsePayload } from "../../src/queue/definition.js";

describe("idempotency cleanup queue boundary", () => {
  it("accepts the scheduled cleanup payload through the exported job definition", () => {
    expect(parsePayload(pruneIdempotencyKeysJob, { version: 1 })).toEqual({ version: 1 });
  });

  it.each([{ version: 2 }, { version: 1, retention_seconds: 0 }, { version: 1, limit: 100_000 }])(
    "rejects invalid cleanup data as a queue payload error: %j",
    (payload) => {
      expect(() => parsePayload(pruneIdempotencyKeysJob, payload)).toThrow(
        expect.objectContaining({ code: "job_payload_invalid" }),
      );
    },
  );
});
