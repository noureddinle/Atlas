import { describe, expect, it, vi } from "vitest";
import type { DatabaseClient } from "../../src/client/types.js";
import { listRecoverablePayments } from "../../src/repositories/payments/recovery.js";
import { listRecoverableRefunds } from "../../src/repositories/refunds/recovery.js";

describe.each([
  { name: "payment", list: listRecoverablePayments, cursor: "after_payment_id" },
  { name: "refund", list: listRecoverableRefunds, cursor: "after_refund_id" },
])("$name recovery input validation", ({ list, cursor }) => {
  const stale_before = new Date("2026-11-24T09:55:00.000Z");

  it.each([0, -1, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid page limit %s before querying",
    async (limit) => {
      const selectFrom = vi.fn();
      await expect(
        list({ selectFrom } as unknown as DatabaseClient, { stale_before, limit }),
      ).rejects.toBeInstanceOf(RangeError);
      expect(selectFrom).not.toHaveBeenCalled();
    },
  );

  it.each([new Date(Number.NaN), "2026-11-24", null, undefined])(
    "rejects invalid cutoff %s before querying",
    async (cutoff) => {
      const selectFrom = vi.fn();
      await expect(
        list({ selectFrom } as unknown as DatabaseClient, { stale_before: cutoff as Date }),
      ).rejects.toBeInstanceOf(RangeError);
      expect(selectFrom).not.toHaveBeenCalled();
    },
  );

  it("rejects a malformed continuation ID before querying", async () => {
    const selectFrom = vi.fn();
    await expect(
      list({ selectFrom } as unknown as DatabaseClient, { stale_before, [cursor]: "not-a-uuid" }),
    ).rejects.toBeInstanceOf(RangeError);
    expect(selectFrom).not.toHaveBeenCalled();
  });
});
