import { describe, expect, it } from "vitest";
import type { DatabaseTransaction } from "../../../src/client/types.js";
import { pruneIdempotencyKeys } from "../../../src/repositories/idempotency/index.js";

describe("idempotency pruning input validation", () => {
  // An unusable transaction ensures invalid inputs fail before database I/O.
  const trx = {} as DatabaseTransaction;

  it.each([0, -1, 5001, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid batch limit %s",
    async (limit) => {
      await expect(pruneIdempotencyKeys(trx, { limit })).rejects.toBeInstanceOf(RangeError);
    },
  );

  it.each([0, 3599, 30 * 24 * 3600 + 1, 3600.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid retention %s",
    async (retention_seconds) => {
      await expect(pruneIdempotencyKeys(trx, { retention_seconds })).rejects.toBeInstanceOf(
        RangeError,
      );
    },
  );
});
