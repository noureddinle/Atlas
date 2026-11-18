// Cards the merchant issues to spend from their Mizan balance (ads, software, supplies).
// Mock store with the async shape the API will have. Test mode only until the account is live.
import type { Mode } from "./types";

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const clone = <T>(v: T): T => structuredClone(v);
const DAY = 86400000;

export type IssuedCardStatus = "active" | "frozen" | "canceled";
export type CardFinish = "graphite" | "sand" | "green";
export const CARD_FINISHES: CardFinish[] = ["graphite", "sand", "green"];
export type SpendCategory =
  "ads" | "software" | "supplies" | "travel" | "telecom" | "other";

export interface IssuedCard {
  id: string;
  name: string;
  holder: string;
  type: "virtual" | "physical";
  network: "visa";
  number: string; // test numbers only, 16 digits
  last4: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  status: IssuedCardStatus;
  finish: CardFinish;
  /** monthly spending limit, minor units */
  limit: number;
  createdAt: string;
}

export interface CardSpend {
  id: string;
  cardId: string;
  merchant: string;
  category: SpendCategory;
  amount: number; // minor units, positive
  status: "approved" | "declined";
  declineReason?: "limit" | "frozen";
  at: string;
}

export type CardWithSpend = IssuedCard & { spent: number };

// ── Test numbers (valid Luhn, never real) ───────────────────────────────────

function luhnDigit(partial: string) {
  let sum = 0;
  for (let i = 0; i < partial.length; i++) {
    let d = Number(partial[partial.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}
function testNumber(seed: number) {
  let s = seed;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  let n = "4000";
  while (n.length < 15) n += Math.floor(r() * 10);
  return n + luhnDigit(n);
}

// ── Seed ────────────────────────────────────────────────────────────────────

const now = Date.now();
const iso = (daysAgo: number, h = 11) => {
  const d = new Date(now - daysAgo * DAY);
  d.setHours(h, (daysAgo * 17) % 60, 0, 0);
  return d.toISOString();
};
const exp = new Date();

function makeCard(
  id: string,
  name: string,
  holder: string,
  limit: number,
  seed: number,
  createdDaysAgo: number,
  finish: CardFinish,
  status: IssuedCardStatus = "active",
): IssuedCard {
  const number = testNumber(seed);
  return {
    id,
    name,
    holder,
    type: "virtual",
    network: "visa",
    number,
    last4: number.slice(-4),
    expMonth: ((seed % 12) + 1) as number,
    expYear: exp.getFullYear() + 3,
    cvc: String(100 + (seed % 900)),
    status,
    finish,
    limit,
    createdAt: iso(createdDaysAgo, 9),
  };
}

let cards: IssuedCard[] = [
  makeCard("card_ads", "Ads", "Salma Bennani", 600000, 4121, 64, "graphite"),
  makeCard(
    "card_software",
    "Software",
    "Imane Chraibi",
    150000,
    7733,
    51,
    "sand",
  ),
  makeCard(
    "card_supplies",
    "Workshop supplies",
    "Youssef Alaoui",
    400000,
    2290,
    38,
    "green",
  ),
];

const S = (
  id: string,
  cardId: string,
  merchant: string,
  category: SpendCategory,
  mad: number,
  daysAgo: number,
  extra: Partial<CardSpend> = {},
): CardSpend => ({
  id,
  cardId,
  merchant,
  category,
  amount: Math.round(mad * 100),
  status: "approved",
  at: iso(daysAgo, 8 + (daysAgo % 10)),
  ...extra,
});

let spends: CardSpend[] = [
  S("csp_01", "card_ads", "Meta Ads", "ads", 850, 1),
  S("csp_02", "card_ads", "Google Ads", "ads", 600, 3),
  S("csp_03", "card_ads", "TikTok Ads", "ads", 420, 6),
  S("csp_04", "card_ads", "Meta Ads", "ads", 900, 9),
  S("csp_05", "card_ads", "Google Ads", "ads", 550, 16),
  S("csp_06", "card_ads", "Meta Ads", "ads", 780, 33),
  S("csp_07", "card_software", "Canva", "software", 119.99, 2),
  S("csp_08", "card_software", "Google Workspace", "software", 288, 5),
  S("csp_09", "card_software", "Notion", "software", 105, 12),
  S("csp_10", "card_software", "Figma", "software", 160, 20),
  S("csp_11", "card_software", "Shopify", "software", 390, 22, {
    status: "declined",
    declineReason: "limit",
  }),
  S("csp_12", "card_supplies", "Marjane", "supplies", 1240.5, 4),
  S("csp_13", "card_supplies", "Bricoma", "supplies", 685, 8),
  S("csp_14", "card_supplies", "Inwi", "telecom", 199, 10),
  S("csp_15", "card_supplies", "ONCF", "travel", 314, 14),
  S("csp_16", "card_supplies", "Bricoma", "supplies", 1020, 27),
  S("csp_17", "card_ads", "Meta Ads", "ads", 820, 41),
  S("csp_18", "card_ads", "Google Ads", "ads", 640, 52),
  S("csp_19", "card_software", "Google Workspace", "software", 288, 36),
  S("csp_20", "card_supplies", "Marjane", "supplies", 960, 47),
  S("csp_21", "card_ads", "Meta Ads", "ads", 700, 68),
  S("csp_22", "card_software", "Google Workspace", "software", 288, 66),
  S("csp_23", "card_supplies", "Bricoma", "supplies", 1380, 74),
  S("csp_24", "card_ads", "TikTok Ads", "ads", 380, 83),
  S("csp_25", "card_ads", "Meta Ads", "ads", 760, 97),
  S("csp_26", "card_software", "Google Workspace", "software", 288, 96),
  S("csp_27", "card_supplies", "Inwi", "telecom", 199, 101),
  S("csp_28", "card_supplies", "Bricoma", "supplies", 870, 109),
].sort((a, b) => b.at.localeCompare(a.at));

// ── Reads ───────────────────────────────────────────────────────────────────

const monthStart = () => {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Approved spend on a card since the 1st of the month (what the monthly limit counts). */
const spentThisMonth = (cardId: string) =>
  spends
    .filter(
      (s) =>
        s.cardId === cardId &&
        s.status === "approved" &&
        Date.parse(s.at) >= monthStart(),
    )
    .reduce((n, s) => n + s.amount, 0);

/** "Ads · •••• 1234", for ledger lines. */
export function cardLabel(id: string) {
  const c = cards.find((x) => x.id === id);
  return c ? `${c.name} · •••• ${c.last4}` : "";
}

/** Every approved card payment, for the balance ledger. */
export function approvedCardSpends(): CardSpend[] {
  return spends.filter((s) => s.status === "approved");
}

export async function listCards(mode: Mode): Promise<CardWithSpend[]> {
  await wait();
  if (mode === "live") return [];
  return clone(cards.map((c) => ({ ...c, spent: spentThisMonth(c.id) })));
}

export async function getCard(
  mode: Mode,
  id: string,
): Promise<CardWithSpend | null> {
  await wait();
  if (mode === "live") return null;
  const c = cards.find((x) => x.id === id);
  return c ? clone({ ...c, spent: spentThisMonth(c.id) }) : null;
}

export async function listCardSpends(
  mode: Mode,
  cardId?: string,
): Promise<CardSpend[]> {
  await wait();
  if (mode === "live") return [];
  return clone(cardId ? spends.filter((s) => s.cardId === cardId) : spends);
}

// ── Writes ──────────────────────────────────────────────────────────────────

export async function createCard(input: {
  name: string;
  holder: string;
  limit: number;
  finish: CardFinish;
}): Promise<CardWithSpend> {
  await wait(500);
  const seed = 1000 + Math.floor(Math.random() * 8999);
  const card = makeCard(
    `card_${Math.random().toString(36).slice(2, 10)}`,
    input.name.trim(),
    input.holder,
    input.limit,
    seed,
    0,
    input.finish,
  );
  card.createdAt = new Date().toISOString();
  cards = [card, ...cards];
  return clone({ ...card, spent: 0 });
}

export async function setCardStatus(id: string, status: IssuedCardStatus) {
  await wait(250);
  cards = cards.map((c) =>
    c.id === id && c.status !== "canceled" ? { ...c, status } : c,
  );
}

export async function setCardLimit(id: string, limit: number) {
  await wait(200);
  cards = cards.map((c) => (c.id === id ? { ...c, limit } : c));
}

export async function renameCard(id: string, name: string) {
  await wait(150);
  cards = cards.map((c) => (c.id === id ? { ...c, name: name.trim() } : c));
}
