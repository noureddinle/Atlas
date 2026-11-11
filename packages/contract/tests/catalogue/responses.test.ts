import { expect, it } from "vitest";
import { MerchantEventSchema } from "../../src/events/schemas.js";
import { MerchantSchema } from "../../src/merchants/schemas.js";
import { PaymentSchema } from "../../src/payments/schemas.js";
import { PayoutSchema } from "../../src/payouts/schemas.js";
import { RefundSchema } from "../../src/refunds/schemas.js";
import { UserSchema } from "../../src/users/schemas.js";
import { WalletSchema } from "../../src/wallets/schemas.js";
import { WebhookEndpointSchema } from "../../src/webhooks/schemas.js";
import {
  endpoint,
  id,
  merchant,
  payment,
  payout,
  refund,
  timestamp,
  user,
  wallet,
} from "../support/fixtures.js";

it.each([
  ["user", UserSchema, user],
  ["merchant", MerchantSchema, merchant],
  ["wallet", WalletSchema, wallet],
  ["payment", PaymentSchema, payment],
  ["refund", RefundSchema, refund],
  ["payout", PayoutSchema, payout],
  ["webhook", WebhookEndpointSchema, endpoint],
] as const)(
  "accepts the explicit %s projection and rejects private fields",
  (_name, schema, payload) => {
    expect(schema.parse(payload)).toEqual(payload);
    expect(
      schema.safeParse({ ...payload, credentialsEncrypted: "synthetic-private" }).success,
    ).toBe(false);
  },
);

it("validates typed webhook payloads instead of forwarding arbitrary outbox JSON", () => {
  const event = {
    id,
    merchantId: id,
    mode: "test",
    createdAt: timestamp,
    apiVersion: "v1",
    type: "payment.succeeded",
    data: { payment: { ...payment, status: "succeeded" } },
  };
  expect(MerchantEventSchema.parse(event)).toEqual(event);
  expect(MerchantEventSchema.safeParse({ ...event, data: { payment } }).success).toBe(false);
  expect(
    MerchantEventSchema.safeParse({ ...event, data: { rawCallback: "private" } }).success,
  ).toBe(false);
  expect(
    MerchantEventSchema.safeParse({
      ...event,
      data: { payment: { ...payment, rawBody: "private" } },
    }).success,
  ).toBe(false);
});
