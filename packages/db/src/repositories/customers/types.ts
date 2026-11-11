import type { Selectable } from "kysely";
import type { JsonObject } from "../../generated/db.js";
import type { Database } from "../../client/types.js";
import type {
  customerColumns,
  customerPrivateColumns,
} from "./columns.js";
import type { AuditActor } from "../audit-logs/types.js";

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

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

/** Both values must be prepared from the same normalized contact. */
export interface EncryptedCustomerContact {
  ciphertext: string;
  blind_index: string;
}

interface CustomerWriteFields {
  name_encrypted?: string | null;
  email?: EncryptedCustomerContact | null;
  phone?: EncryptedCustomerContact | null;
  external_reference?: string | null;

  /** Technical metadata only; supplied objects replace the stored object. */
  metadata?: JsonObject;
}

export interface CreateCustomerInput
  extends CustomerScope, CustomerWriteFields, Audited {
  /** Generate before encryption so each field can be bound to this row ID. */
  id: string;
}

export interface FindOrCreateCustomerByEmailInput
  extends CreateCustomerInput {
  email: EncryptedCustomerContact;
}

export interface UpdateCustomerInput
  extends CustomerTarget, CustomerWriteFields, Audited {}

export interface AnonymizeCustomerInput
  extends CustomerTarget, Audited {}

export interface FindOrCreateCustomerResult {
  customer: Customer;
  created: boolean;
}