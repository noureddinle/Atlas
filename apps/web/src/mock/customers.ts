// Customers (built from payments, grouped by email) and the cards they saved at checkout.
// A saved card is only offered back to a customer after they confirm a code sent to their email.
import { listPayments } from "./api";
import type { CardBrand, Mode, Payment } from "./types";

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const clone = <T>(v: T): T => structuredClone(v);
const norm = (e: string) => e.trim().toLowerCase();

export interface SavedCard {
  id: string;
  brand: CardBrand;
  last4: string;
  expMonth: number;
  expYear: number;
  holder: string;
  addedAt: string;
  lastUsedAt: string | null;
}

export interface CustomerSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  payments: number;
  /** successful payments, gross, minor units */
  spent: number;
  firstAt: string;
  lastAt: string;
  savedCards: SavedCard[];
}

export interface CustomerDetail extends CustomerSummary {
  history: Payment[];
}

const saved = new Map<string, SavedCard[]>();
let seeded = false;

/** Some regular customers (3+ successful payments) saved the card they use most. */
async function seed() {
  if (seeded) return;
  seeded = true;
  const all = await listPayments("test");
  const byEmail = new Map<string, Payment[]>();
  for (const p of all) {
    if (p.status !== "succeeded" || p.wallet) continue;
    const k = norm(p.customer.email);
    byEmail.set(k, [...(byEmail.get(k) ?? []), p]);
  }
  let i = 0;
  for (const [email, list] of byEmail) {
    // About 4 in 10 regulars ticked "save my card"
    const hash = [...email].reduce((n, ch) => n + ch.charCodeAt(0), 0);
    if (list.length < 3 || hash % 5 >= 2) continue;
    const latest = list.sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )[0];
    const first = list[list.length - 1];
    const y = new Date().getFullYear();
    saved.set(email, [
      {
        id: `sc_${(i++).toString(36)}${latest.id.slice(-4)}`,
        brand: latest.card.brand,
        last4: latest.card.last4,
        expMonth: ((latest.card.last4.charCodeAt(0) + i) % 12) + 1,
        expYear: y + 1 + (i % 3),
        holder: latest.customer.name,
        addedAt: first.createdAt,
        lastUsedAt: latest.createdAt,
      },
    ]);
  }
}

// ── Dashboard ───────────────────────────────────────────────────────────────

export async function listCustomers(mode: Mode): Promise<CustomerSummary[]> {
  await seed();
  const all = await listPayments(mode);
  const map = new Map<string, CustomerSummary>();
  for (const p of all) {
    const k = norm(p.customer.email);
    const c = map.get(k) ?? {
      id: p.customer.id,
      name: p.customer.name,
      email: p.customer.email,
      phone: p.customer.phone,
      payments: 0,
      spent: 0,
      firstAt: p.createdAt,
      lastAt: p.createdAt,
      savedCards: saved.get(k) ?? [],
    };
    c.payments += 1;
    if (p.status === "succeeded") c.spent += p.amount - p.refunded;
    if (p.createdAt < c.firstAt) c.firstAt = p.createdAt;
    if (p.createdAt > c.lastAt) {
      c.lastAt = p.createdAt;
      if (p.customer.phone) c.phone = p.customer.phone;
    }
    map.set(k, c);
  }
  return clone(
    [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
  );
}

export async function getCustomer(
  mode: Mode,
  id: string,
): Promise<CustomerDetail | null> {
  const list = await listCustomers(mode);
  const c = list.find((x) => x.id === id);
  if (!c) return null;
  const history = (await listPayments(mode)).filter(
    (p) => norm(p.customer.email) === norm(c.email),
  );
  return clone({ ...c, history });
}

export async function removeSavedCard(email: string, cardId: string) {
  await wait(250);
  const k = norm(email);
  saved.set(
    k,
    (saved.get(k) ?? []).filter((c) => c.id !== cardId),
  );
}

// ── Checkout ────────────────────────────────────────────────────────────────

const pendingCodes = new Map<string, { code: string; tries: number }>();

/** How many cards this email saved, without revealing which ones. */
export async function lookupSavedCards(email: string): Promise<number> {
  await seed();
  await wait(250);
  return saved.get(norm(email))?.length ?? 0;
}

/** Sends a 6-digit code to the customer's email (shown on screen in test mode). */
export async function sendSavedCardCode(email: string) {
  await wait(500);
  const code = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
  pendingCodes.set(norm(email), { code, tries: 0 });
  return { testCode: code };
}

export async function verifySavedCardCode(
  email: string,
  code: string,
): Promise<{ ok: true; cards: SavedCard[] } | { ok: false; left: number }> {
  await wait(450);
  const k = norm(email);
  const p = pendingCodes.get(k);
  if (!p) return { ok: false, left: 0 };
  if (p.code !== code) {
    p.tries += 1;
    const left = Math.max(0, 5 - p.tries);
    if (!left) pendingCodes.delete(k);
    return { ok: false, left };
  }
  pendingCodes.delete(k);
  return { ok: true, cards: clone(saved.get(k) ?? []) };
}

/** Saves a card after a successful payment, when the customer ticked "save". */
export async function saveCustomerCard(
  email: string,
  card: Omit<SavedCard, "id" | "addedAt" | "lastUsedAt">,
) {
  await seed();
  const k = norm(email);
  const list = saved.get(k) ?? [];
  const at = new Date().toISOString();
  const same = list.find(
    (c) => c.brand === card.brand && c.last4 === card.last4,
  );
  if (same) {
    same.lastUsedAt = at;
    same.expMonth = card.expMonth;
    same.expYear = card.expYear;
  } else {
    list.unshift({
      ...card,
      id: `sc_${Math.random().toString(36).slice(2, 10)}`,
      addedAt: at,
      lastUsedAt: at,
    });
  }
  saved.set(k, list);
}

export async function markSavedCardUsed(email: string, cardId: string) {
  const c = saved.get(norm(email))?.find((x) => x.id === cardId);
  if (c) c.lastUsedAt = new Date().toISOString();
}

/** "s••••@gmail.com" */
export function maskEmail(email: string) {
  const [user, domain] = email.trim().split("@");
  if (!domain) return email;
  return `${user.slice(0, 1)}${"•".repeat(Math.max(2, Math.min(4, user.length - 1)))}@${domain}`;
}
