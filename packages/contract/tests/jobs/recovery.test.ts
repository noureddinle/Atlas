import { describe, expect, it } from "vitest";
import {
  JOB_NAMES,
  JobPayloadSchemas,
  RecoverPaymentsPayloadSchema,
  RecoverRefundsPayloadSchema,
} from "../../src/jobs/index.js";

const id = "00000000-0000-4000-8000-000000000001";
const staleBefore = "2026-11-24T10:00:00.000Z";

describe.each([
  {
    resource: "payment",
    name: JOB_NAMES.recoverPayments,
    schema: RecoverPaymentsPayloadSchema,
    cursorKey: "afterPaymentId",
  },
  {
    resource: "refund",
    name: JOB_NAMES.recoverRefunds,
    schema: RecoverRefundsPayloadSchema,
    cursorKey: "afterRefundId",
  },
])("$resource recovery payload", ({ name, schema, cursorKey }) => {
  const cursor = { staleBefore, [cursorKey]: id };

  it("accepts a fresh sweep through both the schema and job registry", () => {
    expect(schema.parse({ version: 1 })).toEqual({ version: 1 });
    expect(JobPayloadSchemas[name].parse({ version: 1 })).toEqual({ version: 1 });
  });

  it("preserves the complete continuation cursor through the job registry", () => {
    const payload = { version: 1, cursor };
    expect(schema.parse(payload)).toEqual(payload);
    expect(JobPayloadSchemas[name].parse(payload)).toEqual(payload);
  });

  it("accepts timestamps with an explicit timezone offset", () => {
    expect(
      schema.safeParse({
        version: 1,
        cursor: { ...cursor, staleBefore: "2026-11-24T11:00:00+01:00" },
      }).success,
    ).toBe(true);
  });

  it.each([
    ["missing version", {}],
    ["unsupported version", { version: 2 }],
    ["string version", { version: "1" }],
    ["unknown top-level field", { version: 1, merchantId: id }],
    ["null cursor", { version: 1, cursor: null }],
    ["empty cursor", { version: 1, cursor: {} }],
    ["missing resource ID", { version: 1, cursor: { staleBefore } }],
    ["missing cutoff", { version: 1, cursor: { [cursorKey]: id } }],
    ["invalid UUID", { version: 1, cursor: { ...cursor, [cursorKey]: "invalid" } }],
    ["invalid date", { version: 1, cursor: { ...cursor, staleBefore: "yesterday" } }],
    [
      "date without timezone",
      { version: 1, cursor: { ...cursor, staleBefore: "2026-11-24T10:00:00" } },
    ],
    ["unknown cursor field", { version: 1, cursor: { ...cursor, page: 2 } }],
    [
      "cursor for another resource",
      {
        version: 1,
        cursor: {
          staleBefore,
          [cursorKey === "afterPaymentId" ? "afterRefundId" : "afterPaymentId"]: id,
        },
      },
    ],
  ])("rejects %s", (_description, payload) => {
    expect(schema.safeParse(payload).success).toBe(false);
    expect(JobPayloadSchemas[name].safeParse(payload).success).toBe(false);
  });
});
