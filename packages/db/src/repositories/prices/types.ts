import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { BillingAuditInput, BillingScope } from "../shared/billing.js";
import type { priceColumns } from "./columns.js";

type PriceRow = Selectable<Database["product_prices"]>;

export type Price = Pick<PriceRow, (typeof priceColumns)[number]>;
export type PricingType = "one_time" | "recurring";
export type BillingInterval = "day" | "week" | "month" | "year";

export interface PriceScope extends BillingScope {
  product_id: string;
}

export interface PriceTarget extends PriceScope {
  price_id: string;
}

interface CreatePriceFields extends PriceScope, BillingAuditInput {
  currency: string;
  unit_amount_minor: bigint;
  /** Optional for both recurring plans and one-time lifetime offers. */
  plan_id?: string | null;
  metadata?: JsonObject;
}

export type CreatePriceInput = CreatePriceFields &
  (
    | {
        pricing_type: "one_time";
        billing_interval?: never;
        interval_count?: never;
      }
    | {
        pricing_type: "recurring";
        billing_interval: BillingInterval;
        interval_count: number;
      }
  );

export interface UpdatePriceInput extends PriceTarget, BillingAuditInput {
  /** Technical metadata only. Replaces the stored object. */
  metadata: JsonObject;
}

export interface ChangePriceStatusInput extends PriceTarget, BillingAuditInput {
  active: boolean;
}

export interface ListPricesInput extends PriceScope {
  active?: boolean;
  plan_id?: string;
  pricing_type?: PricingType;
  limit?: number;
  after_price_id?: string;
}

export interface PricePage {
  items: Price[];
  next_cursor: string | null;
}
