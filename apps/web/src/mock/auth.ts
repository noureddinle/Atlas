// Passwordless sign-in and sign-up: email → 6-digit code → (new accounts) a few details.
// Mock store with the async shape the API will have. The same flow works for both: we never
// reveal whether an email already has an account until the code is verified.
import { getBusiness, updateBusiness, updateProfile } from "./settings";

const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));

export const CODE_LENGTH = 6;
export const RESEND_AFTER_S = 30;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

type Pending = { email: string; code: string; sentAt: number; attempts: number };
let pending: Pending | null = null;
let session: { email: string } | null = { email: "salma@example.ma" };
// Emails that have an account (the seeded owner plus anyone who signs up here)
const accounts = new Set<string>(["salma@example.ma"]);

const normalize = (email: string) => email.trim().toLowerCase();
const makeCode = () => String(Math.floor(Math.random() * 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

async function exists(email: string) {
  return accounts.has(email);
}

/** Sends a code to the address. Returns when the next resend is allowed. */
export async function sendCode(rawEmail: string) {
  await wait(650);
  const email = normalize(rawEmail);
  const now = Date.now();
  if (pending?.email === email && now - pending.sentAt < RESEND_AFTER_S * 1000) {
    return { email, resendAt: pending.sentAt + RESEND_AFTER_S * 1000, testCode: pending.code };
  }
  pending = { email, code: makeCode(), sentAt: now, attempts: 0 };
  return { email, resendAt: now + RESEND_AFTER_S * 1000, testCode: pending.code };
}

export type VerifyError = "wrong" | "expired" | "tooMany";
export type VerifyResult = { ok: true; isNew: boolean } | { ok: false; error: VerifyError; attemptsLeft: number };

export async function verifyCode(rawEmail: string, code: string): Promise<VerifyResult> {
  await wait(550);
  const email = normalize(rawEmail);
  if (!pending || pending.email !== email || Date.now() - pending.sentAt > CODE_TTL_MS) {
    return { ok: false, error: "expired", attemptsLeft: 0 };
  }
  if (pending.attempts >= MAX_ATTEMPTS) return { ok: false, error: "tooMany", attemptsLeft: 0 };
  if (code !== pending.code) {
    pending.attempts += 1;
    const left = MAX_ATTEMPTS - pending.attempts;
    return { ok: false, error: left > 0 ? "wrong" : "tooMany", attemptsLeft: left };
  }
  pending = null;
  const isNew = !(await exists(email));
  if (!isNew) session = { email };
  return { ok: true, isNew };
}

/** New accounts: the person's name and what their business is called. */
export async function completeSignup(rawEmail: string, input: { name: string; business: string }) {
  await wait(700);
  const email = normalize(rawEmail);
  accounts.add(email);
  await updateProfile({ name: input.name.trim(), email });
  const b = await getBusiness();
  await updateBusiness({
    name: input.business.trim(),
    legalName: "",
    ice: "",
    taxId: "",
    rc: "",
    address: "",
    city: b.city,
    supportEmail: email,
    website: "",
    descriptor: "",
  });
  session = { email };
  return { email };
}

export async function getSession() {
  await wait(40);
  return session;
}

export async function signOut() {
  await wait(250);
  session = null;
}
