import { type EmailMessage, EmailMessageSchema, type EncryptedEmailJob } from "@software/contract";
import type { JobHandler } from "../queue/types.js";
import { PermanentJobError } from "../shared/errors.js";
import { emailEncryptionOptions } from "./job.js";
import type { EmailEncryption, EmailTransport } from "./types.js";

export function createEmailJobHandler(options: {
  encryption: EmailEncryption;
  transport: EmailTransport;
  now?: () => number;
}): JobHandler<EncryptedEmailJob> {
  return async (job, context) => {
    let plaintext: Buffer;
    try {
      plaintext = await options.encryption.decrypt(job.ciphertext, emailEncryptionOptions(job.id));
    } catch {
      throw new Error("Email decryption is unavailable");
    }
    try {
      let message: EmailMessage;
      try {
        message = EmailMessageSchema.parse(JSON.parse(plaintext.toString("utf8")));
      } catch {
        throw new PermanentJobError("Invalid encrypted email message");
      }
      if (Date.parse(message.expiresAt) <= (options.now ?? Date.now)()) return;
      await options.transport.send(message, {
        idempotencyKey: `email/${job.id}`,
        signal: context.signal,
      });
    } finally {
      plaintext.fill(0);
    }
  };
}
