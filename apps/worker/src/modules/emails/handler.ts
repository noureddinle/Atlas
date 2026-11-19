import type { EncryptedEmailJob } from "@atlas/contract";
import type { JobHandler } from "@atlas/infra";
import { createEmailJobHandler } from "@atlas/infra";

export type EmailsHandlerOptions = Parameters<typeof createEmailJobHandler>[0];

/** Reuse shared email decryption, expiry, delivery idempotency and buffer cleanup. */
export function createEmailsHandler(options: EmailsHandlerOptions): JobHandler<EncryptedEmailJob> {
  return createEmailJobHandler(options);
}
