import { defineJob } from "../queue/definition.js";
import { assertArgument } from "../shared/errors.js";

export interface EncryptedEmailJob {
  version: 1;
  id: string;
  ciphertext: string;
}
export const emailJob = defineJob<EncryptedEmailJob>({
  name: "emails.send",
  queue: {
    retryLimit: 5,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retryDelayMaxSeconds: 300,
    expireInSeconds: 60,
    retentionSeconds: 86400,
    deleteAfterSeconds: 3600,
    deadLetter: true,
  },
  parse(value) {
    assertArgument(
      value !== null && typeof value === "object" && !Array.isArray(value),
      "Invalid email job",
    );
    const job = value as Record<string, unknown>;
    assertArgument(
      job.version === 1 &&
        typeof job.id === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(job.id),
      "Invalid email job identity",
    );
    assertArgument(
      typeof job.ciphertext === "string" &&
        job.ciphertext.length > 0 &&
        job.ciphertext.length <= 65536,
      "Invalid encrypted email",
    );
    return { version: 1, id: job.id, ciphertext: job.ciphertext };
  },
});
export function emailEncryptionOptions(id: string) {
  return { context: "email_message", aad: `email:v1:${id}` };
}
