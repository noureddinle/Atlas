import { assertArgument, PermanentJobError } from "../shared/errors.js";
import type { EmailTransport } from "./message.js";

export interface ResendTransportOptions {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}
/** Resend's fixed HTTPS API; errors never include response bodies, recipients or secrets. */
export function createResendTransport(options: ResendTransportOptions): EmailTransport {
  assertArgument(
    options.apiKey.length >= 16 && !/\s/.test(options.apiKey),
    "A Resend API key is required",
  );
  const timeoutMs = options.timeoutMs ?? 10000;
  assertArgument(
    Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000,
    "Invalid email timeout",
  );
  const request = options.fetch ?? fetch;
  return {
    async send(message, { idempotencyKey, signal }) {
      let response: Response;
      try {
        response = await request("https://api.resend.com/emails", {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
            : AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new Error("Email provider is unavailable");
      }
      let result: unknown;
      try {
        result = await response.json();
      } catch {
        result = null;
      }
      const data =
        result !== null && typeof result === "object" ? (result as Record<string, unknown>) : {};
      if (response.ok) {
        if (typeof data.id !== "string" || data.id.length < 1 || data.id.length > 256)
          throw new Error("Invalid email provider response");
        return data.id;
      }
      if (
        [408, 425, 429].includes(response.status) ||
        response.status >= 500 ||
        (response.status === 409 && data.name === "concurrent_idempotent_requests")
      )
        throw new Error(`Email provider temporarily unavailable (${response.status})`);
      throw new PermanentJobError(`Email provider rejected the request (${response.status})`);
    },
  };
}
