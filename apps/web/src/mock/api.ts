// Mock API. Every function is async and returns the same shapes the real API will.
// To go live: replace the bodies with fetch calls to the Fastify API (e.g. GET /v1/payments).
import { approvedCardSpends, cardLabel } from "./cards";
import { CUSTOMERS, linkFor, seedLinks, seedPayments } from "./seed";
import type { CardBrand, Mode, Overview, Payment, PaymentFilters, PaymentLink, Transaction } from "./types";

const NOW = Date.now();
let links = seedLinks(NOW);
const payments = seedPayments(NOW, links);
// Link counters come from the payments themselves, so every screen agrees
links = links.map((l) => {
  const paid = payments.filter((p) => p.linkId === l.id && p.status !== "failed" && p.status !== "pending");
  return paid.length ? { ...l, payments: paid.length, collected: paid.reduce((n, p) => n + p.amount - p.refunded, 0) } : l;
});

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;

function inRange(iso: string, range: PaymentFilters["range"]) {
  if (!range || range === "all") return true;
  const t = Date.parse(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (range === "today") return t >= start.getTime();
  return t >= Date.now() - (range === "7d" ? 7 : 30) * DAY;
}

export async function listPayments(mode: Mode, f: PaymentFilters = {}): Promise<Payment[]> {
  await wait();
  if (mode === "live") return [];
  const q = f.q?.trim().toLowerCase();
  return payments.filter(
    (p) =>
      (!f.status?.length || f.status.includes(p.status)) &&
      (!f.channel?.length || f.channel.includes(p.channel)) &&
      (!f.min || p.amount >= f.min) &&
      inRange(p.createdAt, f.range) &&
      (!q ||
        p.id.toLowerCase().includes(q) ||
        p.customer.name.toLowerCase().includes(q) ||
        p.customer.email.includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.card.last4.includes(q)),
  );
}

/** Successful payments by card network over the last 30 days, and how many came through a wallet. */
export async function getCardMix(mode: Mode) {
  await wait();
  const since = Date.now() - 30 * DAY;
  const ok = mode === "live" ? [] : payments.filter((p) => p.status === "succeeded" && Date.parse(p.createdAt) >= since);
  const brands: CardBrand[] = ["cmi", "visa", "mastercard"];
  return {
    total: ok.length,
    volume: ok.reduce((n, p) => n + p.amount, 0),
    wallets: ok.filter((p) => p.wallet).length,
    brands: brands.map((brand) => {
      const list = ok.filter((p) => p.card.brand === brand);
      return { brand, count: list.length, volume: list.reduce((n, p) => n + p.amount, 0) };
    }),
  };
}

export async function getPayment(mode: Mode, id: string): Promise<Payment | null> {
  await wait(120);
  if (mode === "live") return null;
  return payments.find((p) => p.id === id) ?? null;
}

export async function refundPayment(mode: Mode, id: string): Promise<Payment> {
  await wait(500);
  const p = payments.find((x) => x.id === id);
  if (mode === "live" || !p) throw new Error("not_found");
  p.status = "refunded";
  p.refunded = p.amount;
  p.events.push({ type: "refunded", at: new Date().toISOString() });
  return p;
}

export async function listLinks(mode: Mode): Promise<PaymentLink[]> {
  await wait();
  return mode === "live" ? [] : links;
}

export async function createLink(
  mode: Mode,
  input: { title: string; amount: number | null; reusable: boolean; productId?: string },
): Promise<PaymentLink> {
  await wait(400);
  const link: PaymentLink = {
    id: `plink_${Math.random().toString(36).slice(2, 12)}`,
    title: input.title,
    amount: input.amount,
    currency: "MAD",
    slug:
      input.title
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "lien",
    reusable: input.reusable,
    productId: input.productId,
    active: true,
    payments: 0,
    collected: 0,
    createdAt: new Date().toISOString(),
  };
  if (mode === "test") links = [link, ...links];
  return link;
}

export async function setLinkActive(mode: Mode, id: string, active: boolean): Promise<void> {
  await wait(200);
  if (mode === "test") links = links.map((l) => (l.id === id ? { ...l, active } : l));
}

/** Payouts run every Monday at 09:00. */
function lastPayoutAt(now = Date.now()) {
  const monday = new Date(now);
  monday.setHours(9, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  if (monday.getTime() > now) monday.setDate(monday.getDate() - 7);
  return monday.getTime();
}

export async function getOverview(mode: Mode): Promise<Overview> {
  await wait();
  if (mode === "live") {
    return {
      available: 0,
      pending: 0,
      nextPayout: null,
      today: { volume: 0, count: 0, failed: 0 },
      series: [],
      hourly: Array(24).fill(0),
      recent: [],
      month: { volume: 0, count: 0, fees: 0, refunds: 0, disputed: 0, topCustomers: [] },
      links: { active: 0, total: 0, payments: 0, collected: 0 },
    };
  }
  const ok = payments.filter((p) => p.status === "succeeded" || p.status === "pending");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const todays = payments.filter((p) => Date.parse(p.createdAt) >= start.getTime());
  const series = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(start.getTime() - (29 - i) * DAY);
    const next = d.getTime() + DAY;
    const day = ok.filter((p) => {
      const t = Date.parse(p.createdAt);
      return t >= d.getTime() && t < next;
    });
    return { date: d.toISOString(), volume: day.reduce((s, p) => s + p.amount, 0), count: day.length };
  });
  const pending = payments.filter((p) => p.status === "pending").reduce((s, p) => s + p.amount, 0);
  // Card spending since the last payout comes out of what's available
  const available =
    payments.filter((p) => p.status === "succeeded" && !p.events.some((e) => e.type === "paid_out")).reduce((s, p) => s + p.net, 0) -
    approvedCardSpends()
      .filter((c) => Date.parse(c.at) >= lastPayoutAt())
      .reduce((n, c) => n + c.amount, 0);
  const monday = new Date(start);
  monday.setDate(start.getDate() + ((8 - start.getDay()) % 7 || 7));
  return {
    available,
    pending,
    nextPayout: { amount: available, date: monday.toISOString() },
    today: {
      volume: todays.filter((p) => p.status !== "failed").reduce((s, p) => s + p.amount, 0),
      count: todays.length,
      failed: todays.filter((p) => p.status === "failed").length,
    },
    series,
    hourly: Array.from({ length: 24 }, (_, h) =>
      todays.filter((p) => p.status !== "failed" && new Date(p.createdAt).getHours() === h).reduce((n, p) => n + p.amount, 0),
    ),
    recent: payments.slice(0, 6),
    month: monthStats(),
    links: {
      active: links.filter((l) => l.active).length,
      total: links.length,
      payments: links.reduce((n, l) => n + l.payments, 0),
      collected: links.reduce((n, l) => n + l.collected, 0),
    },
  };
}

function monthStats(): Overview["month"] {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const inMonth = payments.filter((p) => Date.parse(p.createdAt) >= start.getTime());
  const paid = inMonth.filter((p) => p.status !== "failed");
  const byCustomer = new Map<string, { customer: Payment["customer"]; amount: number; count: number }>();
  for (const p of paid) {
    const e = byCustomer.get(p.customer.id) ?? { customer: p.customer, amount: 0, count: 0 };
    e.amount += p.amount;
    e.count += 1;
    byCustomer.set(p.customer.id, e);
  }
  return {
    volume: paid.reduce((n, p) => n + p.amount, 0),
    count: paid.length,
    fees: paid.reduce((n, p) => n + p.fee, 0),
    refunds: inMonth.reduce((n, p) => n + p.refunded, 0),
    disputed: inMonth.filter((p) => p.status === "disputed").reduce((n, p) => n + p.amount, 0),
    topCustomers: [...byCustomer.values()].sort((a, b) => b.amount - a.amount).slice(0, 4),
  };
}

// ── Live test stream ──────────────────────────────────────────────────────────
// In test mode the dashboard receives a simulated payment every few seconds, so every screen
// can be seen reacting to new money. Live mode never simulates anything.

// Same prices as the product catalog; deposits vary
const LIVE_ITEMS: [string, number][] = [
  ["Plateau en zellige, 30 cm", 125000],
  ["Lot de 12 carreaux", 64000],
  ["Miroir encadré zellige", 182500],
  ["Commande sur mesure, acompte", 0],
  ["Vasque en tadelakt", 255500],
  ["Livraison Casablanca", 4500],
  ["Atelier initiation zellige (samedi)", 45000],
];

export async function simulateIncomingPayment(): Promise<Payment> {
  const r = Math.random;
  const [description, base] = LIVE_ITEMS[Math.floor(r() * LIVE_ITEMS.length)];
  const amount = base || Math.round((100000 + r() * 200000) / 5000) * 5000;
  const failed = r() < 0.12;
  const pending = !failed && r() < 0.15;
  const now = Date.now();
  const at = (s: number) => new Date(now - 25000 + s * 1000).toISOString();
  const customer = CUSTOMERS[Math.floor(r() * CUSTOMERS.length)];
  const channel = (["link", "link", "checkout", "api"] as const)[Math.floor(r() * 4)];
  const fee = failed ? 0 : Math.round(amount * 0.022);
  const p: Payment = {
    id: `pay_${Math.random().toString(36).slice(2, 16)}`,
    amount,
    currency: "MAD",
    status: failed ? "failed" : pending ? "pending" : "succeeded",
    channel,
    description,
    customer,
    card: { brand: (["visa", "mastercard", "cmi"] as const)[Math.floor(r() * 3)], last4: String(Math.floor(r() * 9000 + 1000)), country: "MA" },
    fee,
    net: failed ? 0 : amount - fee,
    refunded: 0,
    failureCode: failed ? "card_declined" : undefined,
    linkId: channel === "link" ? linkFor(description, links)?.id : undefined,
    createdAt: new Date(now).toISOString(),
    events: [
      { type: "created", at: at(0) },
      { type: "three_ds", at: at(14) },
      failed ? { type: "failed", at: at(22) } : { type: "authorized", at: at(20) },
      ...(failed || pending ? [] : [{ type: "captured" as const, at: at(24) }]),
    ],
  };
  payments.unshift(p);
  if (p.linkId && !failed) {
    links = links.map((l) => (l.id === p.linkId ? { ...l, payments: l.payments + 1, collected: l.collected + amount } : l));
  }
  return p;
}

export async function searchAll(mode: Mode, q: string) {
  await wait(80);
  if (mode === "live" || !q.trim()) return { payments: [], customers: [] };
  const s = q.trim().toLowerCase();
  return {
    payments: payments.filter((p) => p.id.toLowerCase().includes(s) || p.customer.name.toLowerCase().includes(s)).slice(0, 5),
    customers: CUSTOMERS.filter((c) => c.name.toLowerCase().includes(s) || c.email.includes(s)).slice(0, 5),
  };
}

// ── Transactions: every movement of money, derived from payments so it always agrees ──

export const PAYOUT_BANK = "Attijariwafa bank ••4821";

function buildLedger(now = Date.now()): Transaction[] {
  const out: Transaction[] = [];
  const day = (iso: string) => {
    const d = new Date(iso);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const feesByDay = new Map<number, { fee: number; count: number }>();

  for (const p of payments) {
    if (p.status === "failed") continue;
    const suffix = p.id.slice(4);
    out.push({
      id: `txn_${suffix}`,
      type: "payment",
      amount: p.amount,
      currency: "MAD",
      status: p.status === "pending" ? "pending" : "completed",
      at: p.createdAt,
      counterparty: p.customer.name,
      description: p.description,
      paymentId: p.id,
    });
    const k = day(p.createdAt);
    const f = feesByDay.get(k) ?? { fee: 0, count: 0 };
    f.fee += p.fee;
    f.count += 1;
    feesByDay.set(k, f);
    const refund = p.events.find((e) => e.type === "refunded");
    if (refund) {
      out.push({
        id: `txn_rf${suffix}`,
        type: "refund",
        amount: -p.refunded,
        currency: "MAD",
        status: "completed",
        at: refund.at,
        counterparty: p.customer.name,
        description: p.description,
        paymentId: p.id,
      });
    }
    const dispute = p.events.find((e) => e.type === "disputed");
    if (dispute) {
      out.push({
        id: `txn_dp${suffix}`,
        type: "dispute",
        amount: -p.amount,
        currency: "MAD",
        status: "pending",
        at: dispute.at,
        counterparty: p.customer.name,
        description: p.description,
        paymentId: p.id,
      });
    }
  }

  // Card spending (cards issued from the Mizan balance)
  for (const c of approvedCardSpends()) {
    out.push({
      id: `txn_${c.id}`,
      type: "card",
      amount: -c.amount,
      currency: "MAD",
      status: "completed",
      at: c.at,
      counterparty: c.merchant,
      description: cardLabel(c.cardId),
    });
  }

  // One fee line per day (Mizan collects 2.2% per payment)
  for (const [k, f] of feesByDay) {
    const end = Math.min(now, k + 86400000 - 60000);
    out.push({
      id: `txn_fee${k.toString(36)}`,
      type: "fee",
      amount: -f.fee,
      currency: "MAD",
      status: k + 86400000 > now ? "pending" : "completed",
      at: new Date(end).toISOString(),
      counterparty: "Mizan",
      description: "",
      count: f.count,
    });
  }

  // Weekly payouts every Monday 09:00 for the previous week's settled net
  const monday = new Date(now);
  monday.setHours(9, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  if (monday.getTime() > now) monday.setDate(monday.getDate() - 7);
  for (let w = 0; w < 7; w++) {
    const at = monday.getTime() - w * 7 * 86400000;
    const from = at - 7 * 86400000;
    const included = payments.filter((p) => {
      const t = Date.parse(p.createdAt);
      return t >= from && t < at && p.status === "succeeded";
    });
    const spent = approvedCardSpends()
      .filter((c) => {
        const t = Date.parse(c.at);
        return t >= from && t < at;
      })
      .reduce((n, c) => n + c.amount, 0);
    const amount = included.reduce((n, p) => n + p.net, 0) - spent;
    if (!amount) continue;
    out.push({
      id: `txn_po${at.toString(36)}`,
      type: "payout",
      amount: -amount,
      currency: "MAD",
      status: now - at < 2 * 86400000 ? "in_transit" : "completed",
      at: new Date(at).toISOString(),
      counterparty: PAYOUT_BANK,
      description: "",
      count: included.length,
      bank: PAYOUT_BANK,
      arrival: new Date(at + 86400000).toISOString(),
    });
  }

  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export async function listTransactions(mode: Mode): Promise<Transaction[]> {
  await wait();
  return mode === "live" ? [] : buildLedger();
}


/** A payment made on the hosted checkout page. It lands in Payments like any other. */
export async function recordCheckoutPayment(input: {
  linkId?: string;
  description: string;
  amount: number;
  email: string;
  name: string;
  brand: CardBrand;
  last4: string;
  wallet?: "apple_pay" | "google_pay";
  declined?: boolean;
}): Promise<Payment> {
  await wait(300);
  const now = Date.now();
  const at = (s: number) => new Date(now - 20000 + s * 1000).toISOString();
  const failed = !!input.declined;
  const fee = failed ? 0 : Math.round(input.amount * 0.022);
  const p: Payment = {
    id: `pay_${Math.random().toString(36).slice(2, 16)}`,
    amount: input.amount,
    currency: "MAD",
    status: failed ? "failed" : "succeeded",
    channel: input.linkId ? "link" : "checkout",
    description: input.description,
    // Same email, same customer
    customer: (() => {
      const known = payments.find((x) => x.customer.email.toLowerCase() === input.email.trim().toLowerCase())?.customer;
      return known ? { ...known } : { id: `cus_${Math.random().toString(36).slice(2, 10)}`, name: input.name, email: input.email, phone: "" };
    })(),
    card: { brand: input.brand, last4: input.last4, country: "MA" },
    wallet: input.wallet,
    fee,
    net: failed ? 0 : input.amount - fee,
    refunded: 0,
    failureCode: failed ? "card_declined" : undefined,
    linkId: input.linkId,
    createdAt: new Date(now).toISOString(),
    events: [
      { type: "created", at: at(0) },
      ...(input.wallet ? [] : [{ type: "three_ds" as const, at: at(12) }]),
      failed ? { type: "failed" as const, at: at(18) } : { type: "authorized" as const, at: at(18) },
      ...(failed ? [] : [{ type: "captured" as const, at: at(20) }]),
    ],
  };
  payments.unshift(p);
  if (p.linkId && !failed) {
    links = links.map((l) => (l.id === p.linkId ? { ...l, payments: l.payments + 1, collected: l.collected + input.amount } : l));
  }
  return p;
}
