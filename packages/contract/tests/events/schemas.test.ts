import { expect, it } from "vitest";
import { EventTypeSchema, MerchantEventSchema } from "../../src/events/schemas.js";
import { id, payment, payout, refund, timestamp } from "../support/fixtures.js";

const checkoutSession = {
  id,
  merchantId: id,
  mode: "test",
  paymentId: null,
  paymentLinkId: null,
  amountMinor: "100",
  currency: "MAD",
  locale: "fr",
  expiresAt: timestamp,
  completedAt: null,
  createdAt: timestamp,
};
const paymentLink = {
  id,
  merchantId: id,
  mode: "test",
  slug: "synthetic_slug_123456",
  title: "Synthetic link",
  amountMinor: "100",
  currency: "MAD",
  active: true,
  expiresAt: null,
  createdAt: timestamp,
  url: "https://example.invalid/pay/synthetic_slug_123456",
};

it.each(EventTypeSchema.options)("validates the public payload for %s", (type) => {
  const status = type.slice(type.indexOf(".") + 1);
  let data: unknown;
  if (type.startsWith("payment.")) data = { payment: { ...payment, status } };
  else if (type.startsWith("refund.")) data = { refund: { ...refund, status } };
  else if (type.startsWith("payout.")) data = { payout: { ...payout, status } };
  else if (type.startsWith("checkout."))
    data = {
      checkoutSession: { ...checkoutSession, status: status === "completed" ? "complete" : status },
    };
  else if (type.startsWith("payment_link."))
    data = { paymentLink: { ...paymentLink, active: status !== "deactivated" } };
  else
    data = {
      settlement: {
        id,
        merchantId: id,
        walletId: id,
        mode: "test",
        currency: "MAD",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-02",
        grossMinor: "100",
        feesMinor: "0",
        netMinor: "100",
        settledAt: timestamp,
        createdAt: timestamp,
      },
    };
  const event = {
    id,
    merchantId: id,
    mode: "test",
    createdAt: timestamp,
    apiVersion: "v1",
    type,
    data,
  };
  expect(MerchantEventSchema.parse(event)).toEqual(event);
  expect(
    MerchantEventSchema.safeParse({ ...event, data: { rawCallback: "SYNTHETIC_PRIVATE_MARKER" } })
      .success,
  ).toBe(false);
});

it("rejects a deactivation event whose payment link remains active", () => {
  expect(
    MerchantEventSchema.safeParse({
      id,
      merchantId: id,
      mode: "test",
      createdAt: timestamp,
      apiVersion: "v1",
      type: "payment_link.deactivated",
      data: { paymentLink },
    }).success,
  ).toBe(false);
});
