import { describe, expect, it } from "vitest";
import { normalizeAuditLogNames } from "../../src/repositories/audit-logs/normalization.js";
import type { AuditLog } from "../../src/repositories/audit-logs/types.js";
import {
  assertAuditAction,
  serializeAuditActor,
  serializeAuditTarget,
} from "../../src/repositories/audit-logs/validation.js";
import { paymentProviderReceivableCode } from "../../src/repositories/receivable-accounts/validation.js";
import { prepareReconciliation } from "../../src/repositories/reconciliation/validation.js";
import { paymentProviderSafeguardCode } from "../../src/repositories/safeguarding-accounts/validation.js";
import { prepareConfirmedSettlement } from "../../src/repositories/settlements/validation.js";

const actor = { kind: "system", name: "api" } as const;
const scope = { payment_provider_id: 7, mode: "test", currency: "MAD" } as const;

describe("payment provider naming compatibility", () => {
  it("keeps the fingerprint of an existing reconciliation request", () => {
    const request = prepareReconciliation({
      ...scope,
      run_key: "run-1",
      statement_reference: "statement-1",
      statement_as_of: new Date("2026-11-09T00:00:00Z"),
      provider_reported_minor: 1000n,
      actor,
    });
    // Captured from the implementation before the schema/TypeScript rename.
    expect(request.request_hash).toBe(
      "762700fb8063e78f8c0cf2e2aaa3266c225bef635f1e351cf2357be09e30109e",
    );
  });

  it("keeps the fingerprint of an existing settlement request", () => {
    const request = prepareConfirmedSettlement({
      ...scope,
      merchant_id: "10101010-1010-4010-8010-101010101010",
      provider_reference: "settlement-1",
      period_start: "2026-11-08",
      period_end: "2026-11-09",
      settled_at: new Date("2026-11-09T01:00:00Z"),
      confirmation_source: "provider_report",
      gross_minor: 1000n,
      fees_minor: 10n,
      net_minor: 990n,
      lines: [
        {
          payment_id: "20202020-2020-4020-8020-202020202020",
          provider_transaction_reference: "capture-1",
          amount_minor: 1000n,
          fee_minor: 10n,
        },
      ],
      actor,
    });
    expect(request.request_hash).toBe(
      "46d3535a5fd3eef4eccc349779b9b4823b297bd2b28ee7b02afd2bb869c668cc",
    );
  });

  it("keeps immutable account identities under the new API names", () => {
    expect(paymentProviderReceivableCode(scope)).toBe("partner:7:receivable:test:MAD");
    expect(paymentProviderSafeguardCode(scope)).toBe("partner:7:safeguard:test:MAD");
  });

  it("keeps worker identities used in existing journal fingerprints", () => {
    expect(serializeAuditActor({ kind: "worker", name: "process-payment-provider-callback" })).toBe(
      "worker:process-acquirer-callback",
    );
    expect(serializeAuditActor({ kind: "worker", name: "reconcile-payment-provider" })).toBe(
      "worker:reconcile-partner",
    );
  });
});

describe("provider account naming compatibility", () => {
  it.each(["created", "status_changed", "credentials_rotated"] as const)(
    "normalizes historical provider-account %s audits without rewriting stored rows",
    (operation) => {
      const id = "10101010-1010-4010-8010-101010101010";
      const row: AuditLog = {
        id: 1n,
        merchant_id: null,
        actor: "system:api",
        action: `merchant_payment_provider_account.${operation}`,
        target: `merchant_payment_provider_account:${id}`,
        data: {},
        ip: null,
        created_at: new Date("2026-11-14T00:00:00Z"),
      };
      expect(normalizeAuditLogNames(row)).toEqual({
        ...row,
        action: `provider_account.${operation}`,
        target: `provider_account:${id}`,
      });
      expect(row.action).toBe(`merchant_payment_provider_account.${operation}`);
      expect(row.target).toBe(`merchant_payment_provider_account:${id}`);
      expect(() => assertAuditAction(`provider_account.${operation}`)).not.toThrow();
      expect(serializeAuditTarget({ kind: "provider_account", id })).toBe(`provider_account:${id}`);
    },
  );
});
