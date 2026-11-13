import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type {
  BillingAuditInput,
  BillingScope,
} from "../shared/billing.js";
import type { taxRateColumns } from "./columns.js";

type TaxRateRow = Selectable<Database["tax_rates"]>;

export type TaxRate = Pick<
  TaxRateRow,
  (typeof taxRateColumns)[number]
>;

export type TaxRateScope = BillingScope;

export interface TaxRateTarget extends TaxRateScope {
  tax_rate_id: string;
}

export interface ListTaxRatesInput extends TaxRateScope {
  active?: boolean;
  limit?: number;
  after_tax_rate_id?: string;
}

export interface TaxRatePage {
  items: TaxRate[];
  next_cursor: string | null;
}

export interface CreateTaxRateInput
  extends TaxRateScope,
    BillingAuditInput {
  display_name: string;
  description?: string | null;

  percentage: string;

  inclusive: boolean;
  country?: string;
}

export interface UpdateTaxRateInput
  extends TaxRateTarget,
    BillingAuditInput {
  display_name?: string;
  description?: string | null;
  active?: boolean;
}