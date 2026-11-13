import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { BillingAuditInput, BillingScope } from "../shared/billing.js";
import type { TaxConfigurationInput } from "../tax-rates/configuration.js";
import type { subscriptionColumns } from "./columns.js";

export type Subscription = Pick<
  Selectable<Database["subscriptions"]>,
  (typeof subscriptionColumns)[number]
>;
export type SubscriptionStatus = "pending" | "active" | "past_due" | "paused" | "canceled";
export interface SubscriptionScope extends BillingScope {}
export interface SubscriptionTarget extends SubscriptionScope {
  subscription_id: string;
}
export interface CreateSubscriptionInput
  extends SubscriptionScope,
    BillingAuditInput,
    TaxConfigurationInput {
  customer_id: string;
  price_id: string;
  currency: string;
  quantity?: number;
  billing_anchor_at: Date;
  current_period_start: Date;
  current_period_end: Date;
  next_invoice_at: Date;
  metadata?: JsonObject;
}
export interface UpdateSubscriptionInput
  extends SubscriptionTarget,
    BillingAuditInput,
    TaxConfigurationInput {
  metadata?: JsonObject;
}
export interface ChangeSubscriptionStatusInput extends SubscriptionTarget, BillingAuditInput {
  status: "pending" | "active" | "past_due" | "paused";
  next_invoice_at?: Date;
}
export interface CancelSubscriptionInput extends SubscriptionTarget, BillingAuditInput {}
export interface SetSubscriptionCancellationInput extends SubscriptionTarget, BillingAuditInput {
  cancel_at_period_end: boolean;
}
export interface AdvanceSubscriptionPeriodInput extends SubscriptionTarget, BillingAuditInput {
  /** Optimistic check against the period the caller processed. */
  expected_period_start: Date;
  current_period_end: Date;
  next_invoice_at: Date;
  price_id?: string;
  quantity?: number;
}
export interface ListSubscriptionsInput extends SubscriptionScope {
  customer_id?: string;
  price_id?: string;
  status?: SubscriptionStatus;
  limit?: number;
  after_subscription_id?: string;
}
export interface SubscriptionPage {
  items: Subscription[];
  next_cursor: string | null;
}
export interface LockDueSubscriptionsInput extends SubscriptionScope {
  as_of: Date;
  limit?: number;
}
