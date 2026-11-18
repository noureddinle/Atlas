// Deterministic sample data for test mode. Same seed → same payments on every load, with dates
// relative to "now" so the dashboard always looks current.
import type {
  CardBrand,
  Channel,
  Customer,
  FailureCode,
  Payment,
  PaymentEvent,
  PaymentLink,
  PaymentStatus,
} from "./types";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = [
  "Salma Bennani", "Youssef Alaoui", "Nadia Kettani", "Omar Tazi", "Hajar Mansouri",
  "Karim Lahlou", "Sara El Idrissi", "Mehdi Berrada", "Imane Chraibi", "Anas Fassi",
  "Rania Benjelloun", "Hamza Ouazzani", "Kawtar Amrani", "Ayoub Naciri", "Ghita Sqalli",
  "Reda Lamrani", "Zineb Tahiri", "Othmane Kabbaj", "Meryem Filali", "Ilyas Rami",
];

/** Catalogue prices in MAD (same as the product catalog); null = the customer chooses (deposits). */
const ITEMS: [string, number | null][] = [
  ["Plateau en zellige, 30 cm", 1250],
  ["Table basse zellige", 4800],
  ["Vasque en tadelakt", 2555],
  ["Lot de 12 carreaux", 640],
  ["Fontaine murale", 9760],
  ["Commande sur mesure, acompte", null],
  ["Miroir encadré zellige", 1825],
  ["Livraison Casablanca", 45],
  ["Atelier initiation zellige (samedi)", 450],
];
/** Items people often buy two of */
const MULTI = new Set(["Plateau en zellige, 30 cm", "Lot de 12 carreaux", "Atelier initiation zellige (samedi)"]);

const CHANNELS: Channel[] = ["link", "link", "link", "checkout", "checkout", "api"];
const BRANDS: CardBrand[] = ["visa", "visa", "mastercard", "mastercard", "cmi"];
const FAILS: FailureCode[] = ["card_declined", "insufficient_funds", "three_ds_failed", "expired_card"];

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.|\.$/g, "");

const id = (prefix: string, r: () => number, len = 14) => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = prefix;
  for (let i = 0; i < len; i++) out += chars[Math.floor(r() * chars.length)];
  return out;
};

export const CUSTOMERS: Customer[] = (() => {
  const r = rng(7);
  return NAMES.map((name) => ({
    id: id("cus_", r, 10),
    name,
    email: `${slug(name)}@example.ma`,
    phone: `+212 6${Math.floor(r() * 10)} ${String(Math.floor(r() * 90 + 10))} ${String(Math.floor(r() * 90 + 10))} ${String(Math.floor(r() * 90 + 10))}`,
  }));
})();

export function seedLinks(now: number): PaymentLink[] {
  const r = rng(21);
  const base: Omit<PaymentLink, "id" | "createdAt" | "payments" | "collected">[] = [
    { title: "Plateau en zellige, 30 cm", amount: 125000, currency: "MAD", slug: "plateau-zellige-30", productId: "prod_PlateauZ30cm", reusable: true, active: true },
    { title: "Boutique Atelier Zellige", amount: null, currency: "MAD", slug: "atelier-zellige", reusable: true, active: true },
    { title: "Acompte commande sur mesure", amount: 150000, currency: "MAD", slug: "acompte-sur-mesure", productId: "prod_SurMesureAcp", reusable: true, active: true },
    { title: "Commande n° 1042", amount: 125000, currency: "MAD", slug: "commande-1042", reusable: false, active: false },
    { title: "Atelier initiation zellige (samedi)", amount: 45000, currency: "MAD", slug: "atelier-initiation", productId: "prod_AtelierInit1", reusable: true, active: true },
  ];
  return base.map((l, i) => {
    const payments = l.reusable ? Math.floor(r() * 40 + 4) : 1;
    const avg = l.amount ?? 90000;
    return {
      ...l,
      id: id("plink_", r, 10),
      payments,
      collected: payments * avg,
      createdAt: new Date(now - (i * 9 + 3) * 86400000 - Math.floor(r() * 36e5)).toISOString(),
    };
  });
}

const LINK_FOR: Record<string, string> = {
  "Plateau en zellige, 30 cm": "plateau-zellige-30",
  "Commande sur mesure, acompte": "acompte-sur-mesure",
  "Atelier initiation zellige (samedi)": "atelier-initiation",
};
/** A payment through a link goes through the item's own link, or else the shop's open-amount link. */
export function linkFor(title: string, links: PaymentLink[]) {
  return links.find((l) => l.slug === (LINK_FOR[title] ?? "atelier-zellige"));
}

export function seedPayments(now: number, links: PaymentLink[]): Payment[] {
  const r = rng(42);
  const out: Payment[] = [];
  // About four months of history (enough for 3-month averages), denser in recent days
  const count = 440;
  for (let i = 0; i < count; i++) {
    const daysAgo = Math.floor(Math.pow(r(), 1.6) * 120);
    const created = now - daysAgo * 86400000 - Math.floor(r() * 86400000 * (daysAgo === 0 ? 0.6 : 1));
    const [title, price] = ITEMS[Math.floor(r() * ITEMS.length)];
    const qty = MULTI.has(title) && r() < 0.2 ? 2 : 1;
    const amount = price === null ? Math.round((1000 + r() * 2000) / 50) * 5000 : price * 100 * qty;
    const roll = r();
    const status: PaymentStatus =
      roll < 0.78 ? "succeeded" : roll < 0.86 ? "pending" : roll < 0.95 ? "failed" : roll < 0.98 ? "refunded" : "disputed";
    const channel = CHANNELS[Math.floor(r() * CHANNELS.length)];
    const customer = CUSTOMERS[Math.floor(r() * CUSTOMERS.length)];
    const fee = status === "failed" ? 0 : Math.round(amount * 0.022);
    const t = (m: number) => new Date(created + m * 1000).toISOString();
    // Later events (refund, dispute, payout) never land in the future
    const later = (m: number) => new Date(Math.min(created + m * 1000, created + (now - created) * 0.6, now)).toISOString();
    const events: PaymentEvent[] = [{ type: "created", at: t(0) }, { type: "three_ds", at: t(18) }];
    let failureCode: FailureCode | undefined;
    if (status === "failed") {
      failureCode = FAILS[Math.floor(r() * FAILS.length)];
      events.push({ type: "failed", at: t(24) });
    } else {
      events.push({ type: "authorized", at: t(22) });
      if (status !== "pending") events.push({ type: "captured", at: t(25) });
      if (status === "refunded") events.push({ type: "refunded", at: later(86400 * 2) });
      if (status === "disputed") events.push({ type: "disputed", at: later(86400 * 5) });
      if (status === "succeeded" && daysAgo >= 3) events.push({ type: "paid_out", at: later(86400 * 3) });
    }
    out.push({
      id: id("pay_", r),
      amount,
      currency: "MAD",
      status,
      channel,
      description: title,
      customer,
      card: { brand: BRANDS[Math.floor(r() * BRANDS.length)], last4: String(Math.floor(r() * 9000 + 1000)), country: "MA" },
      fee,
      net: status === "failed" ? 0 : amount - fee,
      refunded: status === "refunded" ? amount : 0,
      failureCode,
      // Paid through the item's own link, or the shop's open-amount link
      linkId: channel === "link" ? linkFor(title, links)?.id : undefined,
      createdAt: new Date(created).toISOString(),
      events,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
