import { SubscriptionResponseSchema, type SubscriptionStatus } from "@atlas/contract";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";

export const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
export const at = "2026-11-16T00:00:00.000Z";
export const end = "2026-12-16T00:00:00.000Z";
export const context = {
  principal: { kind: "session", user: { id }, session: { id } },
  merchant: { merchantId: id, mode: "test", role: "owner" },
} as AuthContext;
export const pending = SubscriptionResponseSchema.parse({
  subscription: {
    id,
    merchantId: id,
    mode: "test",
    customerId: id,
    priceId: id,
    currency: "MAD",
    quantity: 1,
    status: "pending",
    taxCalculation: "manual",
    defaultTaxRateId: null,
    billingAnchorAt: at,
    currentPeriodStart: at,
    currentPeriodEnd: end,
    nextInvoiceAt: at,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    metadata: {},
    createdAt: at,
    updatedAt: at,
  },
});
export function snapshotForStatus(status: SubscriptionStatus) {
  return SubscriptionResponseSchema.parse({
    subscription: {
      ...pending.subscription,
      status,
      nextInvoiceAt: status === "paused" || status === "canceled" ? null : end,
      canceledAt: status === "canceled" ? at : null,
    },
  });
}
export const active = snapshotForStatus("active");
export const target = {
  resource: "subscription" as const,
  merchantId: id,
  mode: "test" as const,
  resourceId: id,
};
