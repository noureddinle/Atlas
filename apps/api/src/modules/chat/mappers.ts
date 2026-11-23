import type { ChatRun } from "@atlas/contract";
import { ChatRunSchema } from "@atlas/contract";
import type { StoredChatRun } from "@atlas/db";
import type { ChatRunBinding, ChatRunEncryption } from "@atlas/infra";

/** Every ciphertext of a run is bound to the encryption version stored on its row. */
export function toChatRunBinding(run: StoredChatRun): ChatRunBinding {
  return {
    merchantId: run.merchant_id,
    chatRunId: run.id,
    userId: run.user_id,
    sessionId: run.session_id,
  };
}

export function createChatRunMapper(encryption: ChatRunEncryption) {
  return async function toChatRunDto(run: StoredChatRun): Promise<ChatRun> {
    const result =
      run.status === "succeeded" && run.result_encrypted !== null
        ? await encryption.decryptResult(toChatRunBinding(run), run.result_encrypted)
        : null;
    return ChatRunSchema.parse({
      id: run.id,
      merchantId: run.merchant_id,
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
