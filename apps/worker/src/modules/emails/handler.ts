import type { EncryptedEmailJob } from "@software/contract";
import type { JobHandler } from "@software/infra";
import { createEmailJobHandler } from "@software/infra";

export type EmailsHandlerOptions = Parameters<typeof createEmailJobHandler>[0];

/** Reuse shared email decryption, expiry, delivery idempotency and buffer cleanup. */
export function createEmailsHandler(options: EmailsHandlerOptions): JobHandler<EncryptedEmailJob> {
  return createEmailJobHandler(options);
}
