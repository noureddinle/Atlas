import type { JobHandler } from "../queue/job-queue.js";
import { PermanentJobError } from "../shared/errors.js";
import { type EncryptedEmailJob, emailEncryptionOptions, emailJob } from "./job.js";
import {
  type EmailEncryption,
  type EmailMessage,
  type EmailTransport,
  parseEmailMessage,
} from "./message.js";

export function createEmailJobHandler(options: {
  encryption: EmailEncryption;
  transport: EmailTransport;
  now?: () => number;
}): JobHandler<EncryptedEmailJob> {
  return async (input, context) => {
    const job = emailJob.parse(input);
    let plaintext: Buffer;
    try {
      plaintext = await options.encryption.decrypt(job.ciphertext, emailEncryptionOptions(job.id));
    } catch {
      throw new Error("Email decryption is unavailable");
    }
    try {
      let message: EmailMessage;
      try {
        message = parseEmailMessage(JSON.parse(plaintext.toString("utf8")));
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
