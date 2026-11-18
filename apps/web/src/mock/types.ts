// Shapes the dashboard reads. They mirror what the Fastify API will return, so swapping the
// mock for real calls (src/lib/data/api.ts) does not change any screen.

export type Mode = "test" | "live";

export type PaymentStatus = "succeeded" | "pending" | "failed" | "refunded" | "disputed";
export type Channel = "link" | "checkout" | "api";
export type CardBrand = "visa" | "mastercard" | "cmi";
export type FailureCode = "card_declined" | "insufficient_funds" | "three_ds_failed" | "expired_card";

export type PaymentEventType =
  | "created"
  | "three_ds"
  | "authorized"
  | "captured"
  | "failed"
  | "refunded"
  | "disputed"
  | "paid_out";

export interface PaymentEvent {
  type: PaymentEventType;
  at: string; // ISO date
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
}

export interface Payment {
  id: string;
  amount: number; // minor units (centimes)
  currency: "MAD";
  status: PaymentStatus;
  channel: Channel;
  description: string;
  customer: Customer;
  card: { brand: CardBrand; last4: string; country: "MA" };
  /** paid with a phone wallet on top of the card */
  wallet?: "apple_pay" | "google_pay";
  fee: number;
  net: number;
  refunded: number;
  failureCode?: FailureCode;
  linkId?: string;
  createdAt: string;
  events: PaymentEvent[];
}

export interface PaymentLink {
  id: string;
  title: string;
  /** null: the customer types the amount */
  amount: number | null;
  currency: "MAD";
  slug: string;
  /** set when the link was made from a catalogue product */
  productId?: string;
  reusable: boolean;
  active: boolean;
  payments: number;
  collected: number;
  createdAt: string;
}

export interface Overview {
  available: number;
  pending: number;
  nextPayout: { amount: number; date: string } | null;
  today: { volume: number; count: number; failed: number };
  series: { date: string; volume: number; count: number }[];
  /** today's volume per hour (0–23) */
  hourly: number[];
  recent: Payment[];
  /** current calendar month */
  month: {
    volume: number;
    count: number;
    fees: number;
    refunds: number;
    disputed: number;
    topCustomers: { customer: Customer; amount: number; count: number }[];
  };
  links: { active: number; total: number; payments: number; collected: number };
}

export interface PaymentFilters {
  status?: PaymentStatus[];
  channel?: Channel[];
  q?: string;
  range?: "today" | "7d" | "30d" | "all";
  min?: number; // minor units
}

// ── Invoices ────────────────────────────────────────────────────────────────

export type InvoiceStatus = "draft" | "scheduled" | "open" | "overdue" | "paid" | "void";

export interface InvoiceLine {
  description: string;
  quantity: number;
  /** minor units, excluding VAT */
  unitPrice: number;
}

export type InvoiceEventType = "created" | "sent" | "viewed" | "reminder" | "paid" | "voided";

export interface InvoiceEvent {
  type: InvoiceEventType;
  at: string;
  auto?: boolean;
}

export interface InvoiceCustomer {
  id: string;
  name: string;
  email: string;
  city: string;
  ice?: string;
}

export interface Invoice {
  id: string;
  number: string;
  customer: InvoiceCustomer;
  status: InvoiceStatus;
  lines: InvoiceLine[];
  /** VAT rate in percent (Morocco standard rate is 20) or 0 */
  vatRate: number;
  subtotal: number;
  vat: number;
  total: number;
  currency: "MAD";
  issueDate: string;
  dueDate: string;
  paidAt?: string;
  recurring: boolean;
  reminders: boolean;
  memo?: string;
  note?: string;
  slug: string;
  events: InvoiceEvent[];
}

export interface InvoiceInput {
  customer: InvoiceCustomer;
  lines: InvoiceLine[];
  vatRate: number;
  issueDate: string;
  dueDate: string;
  recurring: boolean;
  reminders: boolean;
  memo?: string;
  draft: boolean;
}

// ── Transactions (ledger) ───────────────────────────────────────────────────

export type TxnType = "payment" | "fee" | "refund" | "dispute" | "payout" | "card";
export type TxnStatus = "pending" | "in_transit" | "completed";

export interface Transaction {
  id: string;
  type: TxnType;
  /** minor units; positive = money in, negative = money out */
  amount: number;
  currency: "MAD";
  status: TxnStatus;
  at: string;
  /** who the money came from or went to */
  counterparty: string;
  description: string;
  /** related payment, for payment / fee / refund / dispute lines */
  paymentId?: string;
  /** fees: how many payments; payouts: how many payments included */
  count?: number;
  /** payouts */
  bank?: string;
  arrival?: string;
}
