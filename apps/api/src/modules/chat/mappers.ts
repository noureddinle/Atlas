import type { ChatRun } from "@software/contract";
import { ChatRunSchema } from "@software/contract";
import type { StoredChatRun } from "@software/db";
import type { ChatRunEncryption } from "@software/infra";

export function createChatRunMapper(encryption: ChatRunEncryption) {
  return async function toChatRunDto(run: StoredChatRun): Promise<ChatRun> {
    const result =
      run.status === "succeeded" && run.result_encrypted !== null
        ? await encryption.decryptResult(
            {
              merchantId: run.merchant_id,
              mode: run.mode,
              chatRunId: run.id,
              userId: run.user_id,
              sessionId: run.session_id,
            },
            run.result_encrypted,
          )
        : null;
    return ChatRunSchema.parse({
      id: run.id,
      merchantId: run.merchant_id,
      mode: run.mode,
      status: run.status,
      createdAt: run.created_at.toISOString(),
      updatedAt: run.updated_at.toISOString(),
      startedAt: run.started_at?.toISOString() ?? null,
      completedAt: run.completed_at?.toISOString() ?? null,
      result,
      failureCode: run.failure_code,
    });
  };
}
