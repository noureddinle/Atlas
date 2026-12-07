import { expect, it } from "vitest";
import { EventTypeSchema, MerchantEventSchema } from "../../src/events/schemas.js";
import { invoice, subscription } from "../support/billing.js";
import { id, payment, payout, refund, timestamp } from "../support/fixtures.js";

const checkoutSession = {
  id,
  merchantId: id,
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
  else if (type === "payout.returned")
    data = {
      payout: {
        ...payout,
        status: "paid",
        paidAt: timestamp,
        return: {
          amountMinor: payout.amountMinor,
          creditedAccountId: id,
          reasonCode: "bank_returned",
          returnedAt: timestamp,
        },
      },
    };
  else if (type.startsWith("payout.")) data = { payout: { ...payout, status } };
  else if (type.startsWith("checkout."))
    data = {
      checkoutSession: { ...checkoutSession, status: status === "completed" ? "complete" : status },
    };
  else if (type.startsWith("payment_link."))
    data = { paymentLink: { ...paymentLink, active: status !== "deactivated" } };
  else if (type.startsWith("invoice."))
    data = {
      invoice: {
        ...invoice,
        status: status === "issued" ? "open" : "paid",
        paidAt: status === "paid" ? timestamp : null,
      },
    };
  else if (type.startsWith("account_application."))
    data = {
      accountApplication: {
        id,
        merchantId: id,
        status,
        businessType: "company",
        legalName: "Synthetic SARL",
        registrationNumber: "RC-1",
        taxIdentifier: null,
        activity: "Retail",
        addressLine: "1 Synthetic street",
        city: "Rabat",
        expectedMonthlyVolumeMinor: "100000",
        mainAccountOpening:
          status === "approved" ? { id, status: "opening", mainAccountId: null } : null,
        submittedAt: timestamp,
        underReviewAt: status === "submitted" ? null : timestamp,
        decidedAt: status === "approved" || status === "rejected" ? timestamp : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    };
  else if (type.startsWith("subscription."))
    data = {
      subscription: {
        ...subscription,
        status: status === "activated" ? "active" : status,
        canceledAt: status === "canceled" ? timestamp : null,
        nextInvoiceAt: status === "canceled" ? null : timestamp,
      },
    };
  else
    data = {
      settlement: {
        id,
        merchantId: id,
        walletId: id,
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

it("accepts an immediately paid zero-total invoice as issued", () => {
  expect(
    MerchantEventSchema.safeParse({
      id,
      merchantId: id,
      createdAt: timestamp,
      apiVersion: "v1",
      type: "invoice.issued",
      data: {
        invoice: {
          ...invoice,
          status: "paid",
          subtotalMinor: "0",
          totalMinor: "0",
          paidAt: timestamp,
        },
      },
    }).success,
  ).toBe(true);
});

it.each([
  { type: "invoice.issued", data: { invoice: { ...invoice, status: "paid", paidAt: timestamp } } },
  { type: "invoice.paid", data: { invoice } },
  { type: "subscription.activated", data: { subscription } },
  { type: "subscription.past_due", data: { subscription: { ...subscription, status: "active" } } },
  { type: "subscription.canceled", data: { subscription: { ...subscription, status: "active" } } },
])("rejects a billing event whose resource has a different state: $type", ({ type, data }) => {
  expect(
    MerchantEventSchema.safeParse({
      id,
      merchantId: id,
      createdAt: timestamp,
      apiVersion: "v1",
      type,
      data,
    }).success,
  ).toBe(false);
});

it("rejects a deactivation event whose payment link remains active", () => {
  expect(
    MerchantEventSchema.safeParse({
      id,
      merchantId: id,
      createdAt: timestamp,
      apiVersion: "v1",
      type: "payment_link.deactivated",
      data: { paymentLink },
    }).success,
  ).toBe(false);
});
