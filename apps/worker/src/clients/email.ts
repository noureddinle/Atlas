import type { Config } from "@software/config";
import { createResendTransport, type EmailTransport } from "@software/infra";

export function createConfiguredEmailTransport(
  config: Pick<Config, "RESEND_API_KEY">,
): EmailTransport {
  if (!config.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required for the email worker");
  }
  return createResendTransport({ apiKey: config.RESEND_API_KEY });
}
