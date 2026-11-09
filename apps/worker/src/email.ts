import type { Config } from "@software/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@software/crypto";
import {
  createEmailJobHandler,
  createResendTransport,
  emailJob,
  JobQueue,
  type Logger,
} from "@software/infra";

export function createAuthEmailWorker(config: Config, logger: Logger) {
  if (!config.RESEND_API_KEY)
    throw new Error("RESEND_API_KEY must be configured for the email worker");
  const encryption = new FieldEncryptor({ keyProvider: createConfiguredKeyProvider(config) });
  const queue = new JobQueue({
    connectionString: config.DATABASE_URL,
    jobs: [emailJob],
    role: "worker",
    logger,
  });
  const handler = createEmailJobHandler({
    encryption,
    transport: createResendTransport({ apiKey: config.RESEND_API_KEY }),
  });
  let starting: Promise<void> | undefined;
  return {
    start(): Promise<void> {
      starting ??= (async () => {
        await queue.start();
        try {
          await queue.work(emailJob, handler, { concurrency: 1, batchSize: 1 });
        } catch (error) {
          await queue.stop();
          throw error;
        }
      })();
      return starting;
    },
    async stop(): Promise<void> {
      await starting?.catch(() => {});
      try {
        await queue.stop();
      } finally {
        encryption.clearCache();
      }
    },
  };
}
