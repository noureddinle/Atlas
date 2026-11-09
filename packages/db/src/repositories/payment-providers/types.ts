import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type PaymentProvider = Selectable<Database["payment_providers"]>;

export type CreatePaymentProviderInput = Pick<PaymentProvider, "code" | "name">;

export interface ChangePaymentProviderStatusInput {
  payment_provider_id: number;
  expected_active: boolean;
  active: boolean;
}

export interface ListPaymentProvidersInput {
  include_inactive?: boolean;
  limit?: number;
  after_payment_provider_id?: number;
}

export interface PaymentProviderPage {
  items: PaymentProvider[];
  next_cursor: number | null;
}
