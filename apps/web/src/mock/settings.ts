// Mock settings store. Same async shape the real API will have; everything lives in memory.
import { listTransactions } from "./api";

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(v: T): T => structuredClone(v);

// ── Profile ─────────────────────────────────────────────────────────────────

export interface Profile {
  name: string;
  email: string;
  phone: string;
}

let profile: Profile = { name: "Salma Bennani", email: "salma@example.ma", phone: "+212 6 61 23 45 67" };

export async function getProfile() {
  await wait();
  return clone(profile);
}
export async function updateProfile(patch: Partial<Profile>) {
  await wait(120);
  profile = { ...profile, ...patch };
  return clone(profile);
}

// ── Business ────────────────────────────────────────────────────────────────

export interface Business {
  name: string;
  legalName: string;
  ice: string;
  taxId: string;
  rc: string;
  address: string;
  city: string;
  supportEmail: string;
  website: string;
  descriptor: string;
}

let business: Business = {
  name: "Atelier Zellige",
  legalName: "Atelier Zellige SARL",
  ice: "002847193000045",
  taxId: "52418873",
  rc: "498213",
  address: "14, rue Ibn Toufail, Maârif",
  city: "Casablanca",
  supportEmail: "contact@example.ma",
  website: "example.ma",
  descriptor: "ATELIER ZELLIGE",
};

export async function getBusiness() {
  await wait();
  return clone(business);
}
export async function updateBusiness(patch: Partial<Business>) {
  await wait(120);
  business = { ...business, ...patch };
  return clone(business);
}

// ── Notifications ───────────────────────────────────────────────────────────

export type NotificationKey = "payments" | "payouts" | "disputes" | "invoices" | "weekly" | "inApp";
let notifications: Record<NotificationKey, boolean> = {
  payments: false,
  payouts: true,
  disputes: true,
  invoices: true,
  weekly: true,
  inApp: true,
};

export async function getNotifications() {
  await wait();
  return clone(notifications);
}
export async function setNotification(key: NotificationKey, on: boolean) {
  await wait(80);
  notifications = { ...notifications, [key]: on };
  return clone(notifications);
}

// ── Security ────────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  device: "desktop" | "phone";
  browser: string;
  os: string;
  city: string;
  lastActive: string;
  current?: boolean;
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
let sessions: Session[] = [
  { id: "ses_1", device: "desktop", browser: "Chrome", os: "macOS", city: "Casablanca", lastActive: ago(0), current: true },
  { id: "ses_2", device: "phone", browser: "Safari", os: "iOS", city: "Casablanca", lastActive: ago(3 * 3600e3) },
  { id: "ses_3", device: "desktop", browser: "Firefox", os: "Windows", city: "Rabat", lastActive: ago(4 * 86400e3) },
];

export async function listSessions() {
  await wait();
  return clone(sessions);
}
export async function revokeSession(id: string) {
  await wait(150);
  sessions = sessions.filter((s) => s.id !== id || s.current);
  return clone(sessions);
}
export async function revokeOtherSessions() {
  await wait(200);
  sessions = sessions.filter((s) => s.current);
  return clone(sessions);
}

// ── Team ────────────────────────────────────────────────────────────────────

export type Role = "owner" | "admin" | "developer" | "viewer";
export interface Member {
  id: string;
  name?: string;
  email: string;
  role: Role;
  status: "active" | "invited";
  you?: boolean;
}

let members: Member[] = [
  { id: "mem_1", name: "Salma Bennani", email: "salma@example.ma", role: "owner", status: "active", you: true },
  { id: "mem_2", name: "Youssef Alaoui", email: "youssef@example.ma", role: "admin", status: "active" },
  { id: "mem_3", name: "Imane Chraibi", email: "imane@example.ma", role: "developer", status: "active" },
  { id: "mem_4", email: "compta@example.ma", role: "viewer", status: "invited" },
];

export async function listMembers() {
  await wait();
  return clone(members);
}
export async function inviteMember(email: string, role: Role) {
  await wait(200);
  if (members.some((m) => m.email.toLowerCase() === email.toLowerCase())) throw new Error("exists");
  members = [...members, { id: `mem_${Date.now()}`, email, role, status: "invited" }];
  return clone(members);
}
export async function setMemberRole(id: string, role: Role) {
  await wait(100);
  members = members.map((m) => (m.id === id && m.role !== "owner" ? { ...m, role } : m));
  return clone(members);
}
export async function removeMember(id: string) {
  await wait(150);
  members = members.filter((m) => m.id !== id || m.role === "owner");
  return clone(members);
}

// ── Payouts ─────────────────────────────────────────────────────────────────

export type PayoutSchedule = "daily" | "weekly" | "monthly";
export interface PayoutSettings {
  bank: string;
  last4: string;
  holder: string;
  schedule: PayoutSchedule;
  weekday: number; // 1 = Monday
}

let payouts: PayoutSettings = { bank: "Attijariwafa bank", last4: "4821", holder: "Atelier Zellige SARL", schedule: "weekly", weekday: 1 };

export async function getPayoutSettings() {
  await wait();
  return clone(payouts);
}
export async function updatePayoutSettings(patch: Partial<PayoutSettings>) {
  await wait(120);
  payouts = { ...payouts, ...patch };
  return clone(payouts);
}

// ── Payment methods ─────────────────────────────────────────────────────────

export type MethodKey = "visa" | "mastercard" | "cmi" | "applePay" | "googlePay" | "international" | "saveCards";
let methods: Record<MethodKey, boolean> = {
  visa: true,
  mastercard: true,
  cmi: true,
  applePay: true,
  googlePay: true,
  /** cards issued outside Morocco */
  international: true,
  /** customers may save a card at checkout */
  saveCards: true,
};
export const CARD_METHODS = ["cmi", "visa", "mastercard"] as const;

export async function getMethods() {
  await wait();
  return clone(methods);
}
export async function setMethod(key: MethodKey, on: boolean) {
  await wait(80);
  const next = { ...methods, [key]: on };
  if (!CARD_METHODS.some((k) => next[k])) throw new Error("last");
  methods = next;
  return clone(methods);
}

// ── Taxes ───────────────────────────────────────────────────────────────────
// Mirrors the API design: rates are never edited once created; archive and create a new one.

export interface TaxRate {
  id: string;
  name: string;
  percentage: number;
  description: string;
  active: boolean;
  createdAt: string;
}
export interface TaxSettings {
  status: "registered" | "exempt";
  pricesIncludeTax: boolean;
  defaultRateId: string | null;
  rates: TaxRate[];
}

let taxes: TaxSettings = {
  status: "registered",
  pricesIncludeTax: true,
  defaultRateId: "txr_20",
  rates: [
    { id: "txr_20", name: "TVA", percentage: 20, description: "Standard rate", active: true, createdAt: ago(200 * 86400e3) },
    { id: "txr_10", name: "TVA", percentage: 10, description: "Reduced rate", active: true, createdAt: ago(200 * 86400e3) },
    { id: "txr_14", name: "TVA", percentage: 14, description: "Former intermediate rate", active: false, createdAt: ago(700 * 86400e3) },
  ],
};

export async function getTaxes() {
  await wait();
  return clone(taxes);
}
export async function updateTaxes(patch: Partial<Omit<TaxSettings, "rates">>) {
  await wait(100);
  taxes = { ...taxes, ...patch };
  return clone(taxes);
}
export async function createTaxRate(input: { name: string; percentage: number; description: string }) {
  await wait(160);
  const rate: TaxRate = { id: `txr_${Date.now().toString(36)}`, ...input, active: true, createdAt: new Date().toISOString() };
  taxes = { ...taxes, rates: [...taxes.rates, rate] };
  return clone(taxes);
}
export async function setTaxRateActive(id: string, active: boolean) {
  await wait(100);
  taxes = {
    ...taxes,
    defaultRateId: !active && taxes.defaultRateId === id ? null : taxes.defaultRateId,
    rates: taxes.rates.map((r) => (r.id === id ? { ...r, active } : r)),
  };
  return clone(taxes);
}

// ── Branding ────────────────────────────────────────────────────────────────

export const BRAND_COLORS = ["#1f5c34", "#1d4ed8", "#7c3aed", "#be123c", "#c2410c", "#0f766e", "#1c1c1c"] as const;
let branding = { color: "#1f5c34" as string };

export async function getBranding() {
  await wait();
  return clone(branding);
}
export async function updateBranding(patch: Partial<typeof branding>) {
  await wait(100);
  branding = { ...branding, ...patch };
  return clone(branding);
}

// ── Billing: Mizan fee statements, derived from the ledger ──────────────────

export interface FeeStatement {
  month: string; // ISO date, first day of month
  payments: number;
  fees: number;
  current: boolean;
}

export async function listFeeStatements(mode: "test" | "live"): Promise<FeeStatement[]> {
  const ledger = await listTransactions(mode);
  const byMonth = new Map<string, FeeStatement>();
  const now = new Date();
  for (const x of ledger) {
    if (x.type !== "fee") continue;
    const d = new Date(x.at);
    const key = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
    const s = byMonth.get(key) ?? {
      month: key,
      payments: 0,
      fees: 0,
      current: d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(),
    };
    s.payments += x.count ?? 0;
    s.fees += -x.amount;
    byMonth.set(key, s);
  }
  return [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month));
}
