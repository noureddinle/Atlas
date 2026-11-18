// Card input helpers: formatting, brand detection and validation (Luhn, expiry, CVC).
import type { CardBrand } from "@/mock/types";

export const digits = (s: string) => s.replace(/\D/g, "");

/** Visa starts with 4; Mastercard 51–55 or 2221–2720. Other Moroccan cards go through CMI. */
export function detectBrand(number: string): CardBrand | null {
  const d = digits(number);
  if (!d) return null;
  if (d.startsWith("4")) return "visa";
  const two = Number(d.slice(0, 2));
  const four = Number(d.slice(0, 4));
  if ((two >= 51 && two <= 55) || (d.length >= 4 && four >= 2221 && four <= 2720)) return "mastercard";
  if (d.length >= 2) return "cmi";
  return null;
}

export const formatNumber = (s: string) =>
  digits(s)
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, "$1 ");

export function formatExpiry(s: string, prev: string) {
  const d = digits(s).slice(0, 4);
  // Typing "1" then "/" or a single digit above 1 means a month like 05
  if (d.length === 1 && Number(d) > 1) return `0${d} / `;
  if (d.length >= 3) return `${d.slice(0, 2)} / ${d.slice(2)}`;
  if (d.length === 2 && s.length > prev.length) return `${d} / `;
  return d;
}

export function luhn(number: string) {
  const d = digits(number);
  if (d.length < 13) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function expiryError(s: string, now = new Date()): "incomplete" | "past" | null {
  const d = digits(s);
  if (d.length !== 4) return "incomplete";
  const m = Number(d.slice(0, 2));
  const y = 2000 + Number(d.slice(2));
  if (m < 1 || m > 12) return "incomplete";
  if (y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth() + 1)) return "past";
  return null;
}

/** Test cards (test mode only): success, decline, and a card that always asks for 3-D Secure. */
export const TEST_CARDS = { success: "4242 4242 4242 4242", decline: "4000 0000 0000 0002" } as const;
