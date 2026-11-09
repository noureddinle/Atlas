import { expect, it } from "vitest";
import { id } from "../../test/fixtures.js";
import { PayCheckoutBodySchema } from "../checkout/requests.js";
import { RequestPayoutBodySchema } from "../payouts/requests.js";
import { RequestRefundBodySchema } from "../refunds/requests.js";
import { CreatePaymentBodySchema } from "./requests.js";

it("transports large centime amounts losslessly and rejects numeric money", () => {
  const body = { walletId: id, amountMinor: "9007199254740993", currency: "MAD" };
  expect(CreatePaymentBodySchema.parse(body)).toEqual(body);
  for (const amountMinor of [1, 0.1, "0", "1.5", "01", "-1", "1e3"]) {
    expect(CreatePaymentBodySchema.safeParse({ ...body, amountMinor }).success).toBe(false);
  }
});

it("lets the service derive actor, merchant, mode, fees and settlement state", () => {
  const payout = { walletId: id, bankAccountId: id, amountMinor: "100", currency: "MAD" };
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
