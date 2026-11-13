import { describe, expect, it } from "vitest";
import { normalizeAuditLogNames } from "../../src/repositories/audit-logs/normalization.js";
import type { AuditLog } from "../../src/repositories/audit-logs/types.js";
import { preparePayoutIntent } from "../../src/repositories/payouts/intent.js";

describe("account naming compatibility", () => {
  it("preserves the payout fingerprint captured before renaming the destination field", () => {
    const intent = preparePayoutIntent({
      merchant_id: "10101010-1010-4010-8010-101010101010",
      mode: "test",
      wallet_id: "20202020-2020-4020-8020-202020202020",
      account_id: "30303030-3030-4030-8030-303030303030",
      currency: "MAD",
      amount_minor: 1000n,
      fee_minor: 10n,
      idempotency_key: "accounts-rename-regression",
      actor: { kind: "system", name: "api" },
    });
    expect(intent.request_hash).toBe(
      "8e5a8dc77eb4f12e2bfb89ae9d2a6a9aa2a127640d8443075c5b47734dc8c434",
    );
    expect(intent.account_id).toBe("30303030-3030-4030-8030-303030303030");
  });

  it.each([
    ["bank_account.created", "bank_account", "account.created", "account"],
    ["bank_account.default_changed", "bank_account", "account.default_changed", "account"],
    ["bank_account.disabled", "bank_account", "account.disabled", "account"],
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
        metadata: {},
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
