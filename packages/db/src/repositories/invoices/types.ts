import type { MerchantTaxProfile, TaxCalculation } from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { BillingAuditInput, BillingScope } from "../shared/billing.js";
import type {
  invoiceColumns,
  invoiceItemColumns,
  invoiceItemTaxColumns,
  invoicePaymentColumns,
  invoicePrivateColumns,
} from "./columns.js";

type InvoiceRow = Selectable<Database["invoices"]>;
export type Invoice = Pick<InvoiceRow, (typeof invoiceColumns)[number]>;
export type InvoicePrivate = Pick<InvoiceRow, (typeof invoicePrivateColumns)[number]>;
export type InvoiceItem = Pick<
  Selectable<Database["invoice_items"]>,
  (typeof invoiceItemColumns)[number]
>;
export type InvoiceItemTax = Pick<
  Selectable<Database["invoice_item_taxes"]>,
  (typeof invoiceItemTaxColumns)[number]
>;
export type InvoiceItemWithTax = InvoiceItem & { tax: InvoiceItemTax | null };
export type InvoicePayment = Pick<
  Selectable<Database["invoice_payments"]>,
  (typeof invoicePaymentColumns)[number]
>;
export type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";
export interface InvoiceScope extends BillingScope {}
export interface InvoiceTarget extends InvoiceScope {
  invoice_id: string;
}

export interface InvoicePeriod {
  start: Date;
  end: Date;
}

export type InvoiceItemInput = {
  description: string;
  quantity: number;

  tax_rate_id?: string | null;
} & (
  | { price_id: string; unit_amount_minor?: never }
  | { price_id?: null; unit_amount_minor: bigint }
);

export interface InvoiceDraftFields {
  tax_calculation?: TaxCalculation;
  default_tax_rate_id?: string | null;
  number?: string | null;
  billing_details_encrypted?: string | null;
  discount_minor?: bigint;
  tax_minor?: bigint;
  period?: InvoicePeriod | null;
  due_at?: Date | null;
  /** Technical metadata only. Objects replace the stored object. */
  metadata?: JsonObject;
}

export interface CreateInvoiceInput extends InvoiceScope, InvoiceDraftFields, BillingAuditInput {
  /** Allocate before encrypting the billing snapshot so AAD can bind it to this ID. */
  id: string;
  customer_id: string;
  currency: string;
  items?: readonly InvoiceItemInput[];
}

export interface UpdateInvoiceDraftInput
  extends InvoiceTarget,
    InvoiceDraftFields,
    BillingAuditInput {}
export interface ReplaceInvoiceItemsInput extends InvoiceTarget, BillingAuditInput {
  items: readonly InvoiceItemInput[];
}
export interface InvoiceDocumentInput extends InvoiceTarget, BillingAuditInput {
  /** Required when issuing calculated invoices; checked against the locked merchant. */
  issuer_tax_profile?: MerchantTaxProfile;
}
export interface UpdateInvoiceMetadataInput extends InvoiceTarget, BillingAuditInput {
  metadata: JsonObject;
}

export interface CreateSubscriptionInvoiceInput extends InvoiceScope, BillingAuditInput {
  id: string;
  subscription_id: string;
  expected_period_start: Date;
  description: string;
  number?: string | null;
  billing_details_encrypted?: string | null;
  discount_minor?: bigint;
  tax_minor?: bigint;
  due_at?: Date | null;
  metadata?: JsonObject;
  additional_items?: readonly InvoiceItemInput[];
}

export interface RecordInvoicePaymentInput extends InvoiceTarget, BillingAuditInput {
  payment_id: string;
}
export interface InvoicePaymentResult {
  invoice: Invoice;
  payment: InvoicePayment;
  replayed: boolean;
}
export interface ListInvoicesInput extends InvoiceScope {
  customer_id?: string;
  subscription_id?: string;
  status?: InvoiceStatus;
  limit?: number;
  after_invoice_id?: string;
}
export interface InvoicePage {
  items: Invoice[];
  next_cursor: string | null;
}
export interface ListInvoicePaymentsInput extends InvoiceTarget {
  limit?: number;
  after_invoice_payment_id?: string;
}
export interface InvoicePaymentPage {
  items: InvoicePayment[];
  next_cursor: string | null;
}
export interface FindSubscriptionInvoiceInput extends InvoiceScope {
  subscription_id: string;
  period_start: Date;
}
export interface InvoiceBalance {
  total_minor: bigint;
  captured_minor: bigint;
  remaining_minor: bigint;
  overpaid_minor: bigint;
}
