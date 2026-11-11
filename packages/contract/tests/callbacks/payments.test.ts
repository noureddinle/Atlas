import { describe, expect, it } from "vitest";
import { PaymentCallbackVerificationSchema } from "../../src/callbacks/index.js";

describe("payment callback authentication metadata", () => {
  it.each(["invalid_payload", "unsupported_event"] as const)(
    "requires explicit authentication status for %s",
    (kind) => {
      expect(PaymentCallbackVerificationSchema.safeParse({ kind }).success).toBe(false);
      expect(
        PaymentCallbackVerificationSchema.safeParse({ kind, signatureValid: "true" }).success,
      ).toBe(false);

      for (const signatureValid of [false, true]) {
        const result = { kind, signatureValid };
        expect(PaymentCallbackVerificationSchema.parse(result)).toEqual(result);
      }
    },
  );

  it("does not allow an invalid signature result to claim successful authentication", () => {
    expect(PaymentCallbackVerificationSchema.parse({ kind: "invalid_signature" })).toEqual({
      kind: "invalid_signature",
    });
    expect(
      PaymentCallbackVerificationSchema.safeParse({
        kind: "invalid_signature",
        signatureValid: true,
      }).success,
    ).toBe(false);
  });

  it("retains the verified normalized-event contract", () => {
    const result = {
      kind: "verified",
      callback: {
        version: 1,
        dedupeKey: "order:pending:1",
        orderRef: "order-1",
        amountMinor: "1000",
        currency: "MAD",
        providerTransactionReference: null,
        status: "pending",
      },
    };

    expect(PaymentCallbackVerificationSchema.parse(result)).toEqual(result);
    expect(
      PaymentCallbackVerificationSchema.safeParse({ ...result, signatureValid: false }).success,
    ).toBe(false);
  });
});
