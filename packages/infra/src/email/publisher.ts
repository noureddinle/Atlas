import { randomUUID } from "node:crypto";
import {
  type EmailMessage,
  EmailMessageSchema,
} from "@software/contract";
import type { KyselyTransactionLike } from "pg-boss";
import type { JobQueue } from "../queue/job-queue.js";
import { emailEncryptionOptions, emailJob } from "./job.js";
import type { EmailEncryption } from "./types.js";

export interface EmailPublisher {
  prepare(): Promise<void>;
  enqueue(
    transaction: KyselyTransactionLike,
    message: EmailMessage,
  ): Promise<void>;
  close(): Promise<void>;
}

export function createEmailPublisher(options: {
  queue: Pick<JobQueue, "start" | "stop" | "send">;
  encryption: EmailEncryption;
  ownsQueue?: boolean;
}): EmailPublisher {
  let starting: Promise<void> | undefined;
  let closing = false;

  async function prepare(): Promise<void> {
    if (closing) {
      throw new Error("Email publisher is closing");
    }

    starting ??= (
      options.ownsQueue === false
        ? Promise.resolve()
        : options.queue.start()
    ).catch((error: unknown) => {
      starting = undefined;
      throw error;
    });

    await starting;
  }

  async function enqueue(
    transaction: KyselyTransactionLike,
    input: EmailMessage,
  ): Promise<void> {
    if (!starting || closing) {
      throw new Error("Email publisher is unavailable");
    }

    const message = EmailMessageSchema.parse(input);
    const id = randomUUID();
    const plaintext = Buffer.from(JSON.stringify(message));

    try {
      const ciphertext = await options.encryption.encrypt(
        plaintext,
        emailEncryptionOptions(id),
      );

      const queued = await options.queue.send(
        emailJob,
        { version: 1, id, ciphertext },
        { transaction, id },
      );

      if (!queued) {
        throw new Error("Email job was not scheduled");
      }
    } finally {
      plaintext.fill(0);
    }
  }

  async function close(): Promise<void> {
    closing = true;
    await starting?.catch(() => {});

    if (options.ownsQueue !== false) {
      await options.queue.stop();
    }
  }

  return { prepare, enqueue, close };
}