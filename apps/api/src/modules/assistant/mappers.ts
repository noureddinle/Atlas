import type { AssistantJob } from "@software/contract";
import { AssistantJobSchema } from "@software/contract";
import type { StoredAssistantJob } from "@software/db";
import type { AssistantJobEncryption } from "@software/infra";

export function createAssistantJobMapper(encryption: AssistantJobEncryption) {
  return async function toAssistantJobDto(job: StoredAssistantJob): Promise<AssistantJob> {
    const result =
      job.status === "succeeded" && job.result_encrypted !== null
        ? await encryption.decryptResult(
            {
              merchantId: job.merchant_id,
              mode: job.mode,
              assistantJobId: job.id,
              userId: job.user_id,
              sessionId: job.session_id,
            },
            job.result_encrypted,
          )
        : null;
    return AssistantJobSchema.parse({
      id: job.id,
      merchantId: job.merchant_id,
      mode: job.mode,
      status: job.status,
      createdAt: job.created_at.toISOString(),
      updatedAt: job.updated_at.toISOString(),
      startedAt: job.started_at?.toISOString() ?? null,
      completedAt: job.completed_at?.toISOString() ?? null,
      result,
      failureCode: job.failure_code,
    });
  };
}
