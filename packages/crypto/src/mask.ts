/**
 * Display helpers: show just enough of a sensitive value for a human to
 * recognise it. For UIs and support tools — logs should not contain these
 * values at all.
 */

const MASK = "•";

/** "007780000123456789012345" → "••••••••••••••••••••2345" */
export function maskTail(value: string, visible = 4): string {
  if (typeof value !== "string" || value.length === 0) return "";
  const keep = Math.max(0, Math.min(visible, Math.floor(value.length / 2)));
  return MASK.repeat(value.length - keep) + value.slice(value.length - keep);
}

/** RIB for display: "RIB •••• 2345" (digits only, last 4 kept). */
export function maskRib(rib: string): string {
  const digits = rib.replace(/\D+/g, "");
  if (digits.length < 8) return "RIB ••••";
  return `RIB ${MASK.repeat(4)} ${digits.slice(-4)}`;
}

/** "salma.amrani@example.com" → "s•••••••••••@example.com" */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return MASK.repeat(Math.min(email.length, 8));
  const local = email.slice(0, at);
  return `${local[0]}${MASK.repeat(Math.max(local.length - 1, 1))}${email.slice(at)}`;
}

/** "+212612345678" → "+212 •••• •• 78" */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D+/g, "");
  if (digits.length < 6) return MASK.repeat(4);
  const cc = phone.trim().startsWith("+") && digits.startsWith("212") ? "+212 " : "";
  return `${cc}${MASK.repeat(4)} ${MASK.repeat(2)} ${digits.slice(-2)}`;
}
