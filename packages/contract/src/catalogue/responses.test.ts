import { expect, it } from "vitest";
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
} from "../../test/fixtures.js";
import { MerchantEventSchema } from "../events/schemas.js";
import { MerchantSchema } from "../merchants/schemas.js";
import { PaymentSchema } from "../payments/schemas.js";
import { PayoutSchema } from "../payouts/schemas.js";
import { RefundSchema } from "../refunds/schemas.js";
import { UserSchema } from "../users/schemas.js";
import { WalletSchema } from "../wallets/schemas.js";
import { WebhookEndpointSchema } from "../webhooks/schemas.js";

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
