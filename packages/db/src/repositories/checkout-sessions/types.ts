import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { PaymentClaimResult } from "../payments/types.js";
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

export type CheckoutSessionDetail = CheckoutSession &
  Pick<SessionRow, (typeof checkoutContactColumns)[number]> & {
    line_items: CheckoutLineItem[];
  };

/** What the hosted checkout page may show. No merchant metadata or internal IDs. */
export interface PublicCheckoutSession {
  id: string;
  mode: SessionRow["mode"];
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
  line_items: Omit<CheckoutLineItem, "checkout_session_id">[];
}

export interface CheckoutScope {
  merchant_id: string;
  mode: SessionRow["mode"];
}

export interface CheckoutSessionTarget extends CheckoutScope {
  checkout_session_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CheckoutLineItemInput {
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

export interface CreateCheckoutSessionInput extends CheckoutScope, Audited {
  /**
   * SHA-256 hex of the public URL token (packages/crypto createSecretToken).
   * The raw token goes in the URL only; it is never stored.
   */
  public_token_hash: string;
  /** Server-trusted total. Must equal the line items' total when items are given. */
  amount_minor: bigint;
  currency: "MAD";
  locale?: CheckoutLocale;
  payment_link_id?: string;
  wallet_id: string;
  line_items?: readonly CheckoutLineItemInput[];
  customer?: { email?: string; phone?: string; name?: string };
  success_url?: string;
  cancel_url?: string;
  branding?: CheckoutBrandingInput;
  /** Up to 20 string pairs for the merchant's own references. Never PII or secrets. */
  metadata?: Readonly<Record<string, string>>;
  /** 5 minutes to 24 hours. Default 24 hours. */
  expires_in_seconds?: number;
}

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
