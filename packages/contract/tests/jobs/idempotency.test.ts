import { describe, expect, it } from "vitest";
import {
  JOB_NAMES,
  JobNameSchema,
  JobPayloadSchemas,
  PruneIdempotencyKeysPayloadSchema,
} from "../../src/index.js";

describe("idempotency cleanup job payload", () => {
  it("accepts the supported payload through the public schema and job registry", () => {
    const payload = { version: 1 };
    expect(JobNameSchema.parse(JOB_NAMES.pruneIdempotencyKeys)).toBe("prune-idempotency-keys");
    expect(PruneIdempotencyKeysPayloadSchema.parse(payload)).toEqual(payload);
    expect(JobPayloadSchemas[JOB_NAMES.pruneIdempotencyKeys].parse(payload)).toEqual(payload);
  });

  it.each([
    ["missing payload", undefined],
    ["null", null],
    ["array", []],
    ["missing version", {}],
    ["unsupported version", { version: 2 }],
    ["string version", { version: "1" }],
    ["caller-chosen retention", { version: 1, retention_seconds: 0 }],
    ["caller-chosen batch size", { version: 1, limit: 100_000 }],
    ["merchant scope", { version: 1, merchantId: "private-owner" }],
    ["copied response", { version: 1, responseBody: { private: "data" } }],
  ])("rejects %s", (_name, payload) => {
    expect(PruneIdempotencyKeysPayloadSchema.safeParse(payload).success).toBe(false);
    expect(JobPayloadSchemas[JOB_NAMES.pruneIdempotencyKeys].safeParse(payload).success).toBe(
      false,
    );
  });
});
