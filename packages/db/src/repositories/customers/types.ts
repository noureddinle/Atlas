import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type {
  customerColumns,
  customerPrivateColumns,
} from "./columns.js";

type CustomerRow = Selectable<Database["customers"]>;

export type Customer = Pick<
  CustomerRow,
  (typeof customerColumns)[number]
>;

export type CustomerPrivate = Pick<
  CustomerRow,
  (typeof customerPrivateColumns)[number]
>;

export interface CustomerScope {
  merchant_id: string;
  mode: CustomerRow["mode"];
}

export interface CustomerTarget extends CustomerScope {
  customer_id: string;
}

export interface FindCustomerByEmailIndexInput extends CustomerScope {
  email_index: string;
}

export interface ListCustomersInput extends CustomerScope {
  include_anonymized?: boolean;
  limit?: number;
  after_customer_id?: string;
}

export type ListCustomersByPhoneIndexInput = Omit<
  ListCustomersInput,
  "include_anonymized"
> & {
  phone_index: string;
};

export interface ListCustomerPaymentsInput extends CustomerTarget {
  limit?: number;
  after_payment_id?: string;
}

export interface CustomerPage {
  items: Customer[];
  next_cursor: string | null;
}