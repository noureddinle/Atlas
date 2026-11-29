import { expect, it } from "vitest";
import { PayCheckoutBodySchema } from "../../src/checkout/requests.js";
import { CreatePaymentBodySchema } from "../../src/payments/requests.js";
import { RequestPayoutBodySchema } from "../../src/payouts/requests.js";
import { RequestRefundBodySchema } from "../../src/refunds/requests.js";
import { id } from "../support/fixtures.js";

it("transports large centime amounts losslessly and rejects numeric money", () => {
  const body = { walletId: id, amountMinor: "9007199254740993", currency: "MAD" };
  expect(CreatePaymentBodySchema.parse(body)).toEqual(body);
  for (const amountMinor of [1, 0.1, "0", "1.5", "01", "-1", "1e3"]) {
    expect(CreatePaymentBodySchema.safeParse({ ...body, amountMinor }).success).toBe(false);
  }
});

it("lets the service derive actor, merchant, mode, fees and settlement state", () => {
  const payout = { sourceAccountId: id, recipientId: id, amountMinor: "100", currency: "MAD" };
  expect(RequestPayoutBodySchema.safeParse(payout).success).toBe(true);
  for (const extra of [
    { actor: "system" },
    { merchantId: id },
    { mode: "live" },
    { feeMinor: "0" },
    { status: "paid" },
    { paymentProviderRef: "invented" },
  ]) {
    expect(RequestPayoutBodySchema.safeParse({ ...payout, ...extra }).success).toBe(false);
  }
  expect(
    RequestRefundBodySchema.safeParse({
      paymentId: id,
      amountMinor: "100",
      currency: "MAD",
      reason: "duplicate",
    }).success,
  ).toBe(true);
  expect(
    RequestRefundBodySchema.safeParse({
      paymentId: id,
      amountMinor: "100",
      currency: "MAD",
      reason: "invented",
    }).success,
  ).toBe(false);
});

it("rejects card-entry fields at the checkout boundary", () => {
  for (const extra of [
    { pan: "synthetic" },
    { cardNumber: "synthetic" },
    { cvv: "synthetic" },
    { status: "complete" },
  ]) {
    expect(PayCheckoutBodySchema.safeParse(extra).success).toBe(false);
  }
});
