import { assertArgument } from "../shared/errors.js";

export interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  /** Do not deliver an authentication link after its token expires. */
  expiresAt: string;
}
export interface EmailTransport {
  send(
    message: EmailMessage,
    options: { idempotencyKey: string; signal?: AbortSignal },
  ): Promise<string>;
}
export interface EmailEncryption {
  encrypt(value: Buffer, options: { context: string; aad: string }): Promise<string>;
  decrypt(value: string, options: { context: string; aad: string }): Promise<Buffer>;
}
export function parseEmailMessage(value: unknown): EmailMessage {
  assertArgument(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "Invalid email message",
  );
  const m = value as Record<string, unknown>;
  const single = (v: unknown, max: number): v is string =>
    typeof v === "string" && v.length > 0 && v.length <= max && !/[\r\n]/.test(v);
  assertArgument(
    single(m.from, 320) && single(m.to, 254) && single(m.subject, 200),
    "Invalid email headers",
  );
  assertArgument(
    typeof m.text === "string" && m.text.length > 0 && m.text.length <= 16384,
    "Invalid email text",
  );
  assertArgument(
    typeof m.expiresAt === "string" && Number.isFinite(Date.parse(m.expiresAt)),
    "Invalid email expiry",
  );
  return { from: m.from, to: m.to, subject: m.subject, text: m.text, expiresAt: m.expiresAt };
}
