import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { PaymentClaimResult } from "../payments/types.js";
import type { BillingInterval } from "../prices/types.js";
import type { TaxConfigurationInput } from "../tax-rates/configuration.js";
import type {
  checkoutContactColumns,
  checkoutLineItemColumns,
  checkoutSessionColumns,
} from "./columns.js";

type SessionRow = Selectable<Database["checkout_sessions"]>;

export type CheckoutSession = Pick<SessionRow, (typeof checkoutSessionColumns)[number]>;
export type CheckoutLineItem = Pick<
  Selectable<Database["checkout_line_items"]>,
  (typeof checkoutLineItemColumns)[number]
>;
export type CheckoutStatus = SessionRow["status"];
export type CheckoutLocale = "fr" | "ar" | "ary" | "en";
export type CheckoutLineTax = Pick<
  Selectable<Database["checkout_line_item_taxes"]>,
  | "tax_rate_id"
  | "display_name"
  | "country"
  | "percentage"
  | "inclusive"
  | "taxable_amount_minor"
  | "amount_minor"
>;
export type CheckoutLineItemWithTax = CheckoutLineItem & { tax: CheckoutLineTax | null };

export type CheckoutSessionDetail = CheckoutSession &
  Pick<SessionRow, (typeof checkoutContactColumns)[number]> & {
    line_items: CheckoutLineItemWithTax[];
  };

export interface CheckoutRecurringBilling {
  billing_interval: BillingInterval;
  interval_count: number;
}

/** What the hosted checkout page may show. No merchant metadata or internal IDs. */
export interface PublicCheckoutSession {
  subtotal_minor: bigint;
  discount_minor: bigint;
  tax_minor: bigint;
  inclusive_tax_minor: bigint;
  issuer_vat_status: string | null;
  id: string;
  status: CheckoutStatus;
  amount_minor: bigint;
  currency: string;
  locale: string;
  success_url: string | null;
  cancel_url: string | null;
  branding: SessionRow["branding"];
  completed_at: Date | null;
  expires_at: Date;
  customer_email: string | null;
  customer_phone: string | null;
  customer_name: string | null;
  merchant_display_name: string;
  merchant_logo_url: string | null;
  recurring: CheckoutRecurringBilling | null;
  line_items: (Pick<CheckoutLineItem, "name" | "quantity" | "unit_amount_minor" | "image_url"> & {
    tax: CheckoutLineTax | null;
  })[];
}

export interface CheckoutScope {
  merchant_id: string;
}

export interface CheckoutSessionTarget extends CheckoutScope {
  checkout_session_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CheckoutLineItemInput {
  tax_rate_id?: string | null;
  name: string;
  quantity: number;
  unit_amount_minor: bigint;
  image_url?: string | null;
}

export interface CheckoutBrandingInput {
  /** "#RRGGBB" */
  color?: string;
  logo_url?: string;
}

interface CheckoutCreationInput extends CheckoutScope, Audited {
  public_token_hash: string;
  locale?: CheckoutLocale;
  wallet_id: string;
  customer?: { email?: string; phone?: string; name?: string };
  success_url?: string;
  cancel_url?: string;
  branding?: CheckoutBrandingInput;
  /** Up to 20 string pairs for the merchant's own references. Never PII or secrets. */
  metadata?: Readonly<Record<string, string>>;
  /** 5 minutes to 24 hours. Default 24 hours. */
  expires_in_seconds?: number;
}

export interface CreatePricedCheckoutSessionInput
  extends CheckoutCreationInput,
    TaxConfigurationInput {
  invoice_id?: never;
  amount_minor: bigint;
  currency: "MAD";
  payment_link_id?: string;
  customer_id?: string;
  line_items?: readonly CheckoutLineItemInput[];
}

export interface CreateInvoiceCheckoutSessionInput extends CheckoutCreationInput {
  invoice_id: string;
  amount_minor?: never;
  currency?: never;
  customer_id?: never;
  payment_link_id?: never;
  line_items?: never;
  tax_calculation?: never;
  default_tax_rate_id?: never;
}

export type CreateCheckoutSessionInput =
  | CreatePricedCheckoutSessionInput
  | CreateInvoiceCheckoutSessionInput;

export interface AttachCheckoutPaymentInput extends CheckoutSessionTarget {
  payment_id: string;
}

export interface CheckoutTransitionResult {
  session: CheckoutSession;
  /** False when the session was already in the target state (safe replay). */
  changed: boolean;
}

export interface CancelCheckoutSessionInput extends CheckoutSessionTarget, Audited {}

export interface ExpireCheckoutSessionsInput {
  limit?: number;
}

export interface ListCheckoutSessionsInput extends CheckoutScope {
  status?: CheckoutStatus;
  limit?: number;
  after_checkout_session_id?: string;
}

export interface CheckoutSessionPage {
  items: CheckoutSession[];
  next_cursor: string | null;
}

export interface CheckoutTokenTarget extends CheckoutSessionTarget {
  public_token_hash: string;
}

export interface PrepareCheckoutPaymentInput extends CheckoutTokenTarget, Audited {
  idempotency_key: string;
  customer?: { email?: string; phone?: string; name?: string };
}

export interface CheckoutPaymentDispatch extends PaymentClaimResult {
  session: CheckoutSession;
  redirect_encrypted: string | null;
}

export interface RecordCheckoutRedirectInput extends CheckoutSessionTarget {
  payment_id: string;
  redirect_encrypted: string;
}

export interface ExpireCheckoutSessionInput extends CheckoutSessionTarget, Audited {}
