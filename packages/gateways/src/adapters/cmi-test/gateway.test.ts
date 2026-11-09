import { expect, it } from "vitest";
import { getPaymentGateway } from "../../registry/index.js";

it("requires explicit stub configuration and never authenticates a forged success callback", async () => {
  const gateway = getPaymentGateway("cmi_test");
  const input = {
    idempotencyKey: "synthetic-payment-key",
    orderRef: "synthetic-order",
    amountMinor: 29950n,
    currency: "MAD" as const,
    successUrl: "https://example.invalid/ok",
    cancelUrl: "https://example.invalid/cancel",
    callbackUrl: "https://example.invalid/callback",
  };
  await expect(gateway.createPayment(input)).rejects.toThrow("explicitly configured");
  expect(
    await gateway.verifyCallback("oid=synthetic-order&Response=Approved&TransId=synthetic-txn", {}),
  ).toMatchObject({ valid: false, status: "pending", orderRef: "synthetic-order" });
  expect(await gateway.refund({ orderRef: input.orderRef, amountMinor: 1n })).toMatchObject({
    status: "pending",
  });
  const configured = getPaymentGateway("cmi-test", {
    hostedPageUrl: "https://example.invalid/hosted",
  });
  expect(await configured.createPayment(input)).toMatchObject({
    redirectUrl: "https://example.invalid/hosted",
    formFields: { amount: "299.50", currency: "504" },
  });
  expect(() => getPaymentGateway("unknown")).toThrow("Unsupported payment provider");
});
