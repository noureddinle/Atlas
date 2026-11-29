import { describe, expect, it } from "vitest";
import { normalizeAuditLogNames } from "../../src/repositories/audit-logs/normalization.js";
import type { AuditLog } from "../../src/repositories/audit-logs/types.js";
import { preparePayoutIntent } from "../../src/repositories/payouts/intent.js";

describe("account naming compatibility", () => {
  it("fingerprints the payout intent without a mode", () => {
    const intent = preparePayoutIntent({
      merchant_id: "10101010-1010-4010-8010-101010101010",
      source_account_id: "20202020-2020-4020-8020-202020202020",
      recipient_id: "30303030-3030-4030-8030-303030303030",
      currency: "MAD",
      amount_minor: 1000n,
      fee_minor: 10n,
      idempotency_key: "accounts-rename-regression",
      actor: { kind: "system", name: "api" },
    });
    expect(intent.request_hash).toBe(
      "e020fb0887f34ea3c6d1bc71d7c33ca11677ff328bb02583f71c4e84fe42d852",
    );
    expect(intent.recipient_id).toBe("30303030-3030-4030-8030-303030303030");
  });

  it.each([
    ["bank_account.created", "bank_account", "recipient.created", "recipient"],
    ["bank_account.default_changed", "bank_account", "recipient.default_changed", "recipient"],
    ["bank_account.disabled", "bank_account", "recipient.disabled", "recipient"],
    ["account.created", "account", "recipient.created", "recipient"],
    ["account.disabled", "account", "recipient.disabled", "recipient"],
    [
      "bank_verification.created",
      "bank_verification",
      "account_verification.created",
      "account_verification",
    ],
    [
      "bank_verification.result_applied",
      "bank_verification",
      "account_verification.result_applied",
      "account_verification",
    ],
  ])(
    "normalizes historical %s audit names without mutating the row",
    (action, kind, nextAction, nextKind) => {
      const row: AuditLog = {
        id: 1n,
        merchant_id: null,
        actor: "system:api",
        action,
        target: `${kind}:10101010-1010-4010-8010-101010101010`,
        data: {},
        ip: null,
        created_at: new Date("2026-11-13T00:00:00Z"),
      };
      expect(normalizeAuditLogNames(row)).toEqual({
        ...row,
        action: nextAction,
        target: `${nextKind}:10101010-1010-4010-8010-101010101010`,
      });
      expect(row.action).toBe(action);
      expect(row.target).toBe(`${kind}:10101010-1010-4010-8010-101010101010`);
    },
  );
});
