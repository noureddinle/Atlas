import {
  createEmailPublisher,
  type EmailEncryption,
  type EmailPublisher,
  type JobQueue,
} from "@software/infra";

export function createApiEmailPublisher(options: {
  encryption: EmailEncryption;
  queue: Pick<JobQueue, "start" | "stop" | "send">;
}): EmailPublisher {
  return createEmailPublisher({ ...options, ownsQueue: false });
}
