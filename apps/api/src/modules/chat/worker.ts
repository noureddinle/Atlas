import {
  type AcknowledgedResponse,
  type ChatWorkerLease,
  type ChatWorkerStartResponse,
  ChatWorkerStartResponseSchema,
  chatContract,
  type chatWorkerContract,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findLeasedChatRun,
  hasChatRunLease,
} from "@atlas/db";
import type { ChatProgressStore, ChatRunEncryption } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { z } from "zod";
import { requireMerchantAccess } from "../merchants/access/index.js";
import type { ChatGrants } from "./grants.js";

type ChatWorkerProgressBody = z.infer<typeof chatWorkerContract.progress.schema.body>;

interface ChatWorkerServiceOptions {
  db: DatabaseClient;
  encryption: Pick<ChatRunEncryption, "decryptRequest">;
  grants: Pick<ChatGrants, "issue">;
  progress?: Pick<ChatProgressStore, "write">;
}

function inactiveLease(): AppError {
  return new AppError("conflict", "Chat run lease is no longer active.");
}

export function createChatWorkerService({
  db,
  encryption,
  grants,
  progress,
}: ChatWorkerServiceOptions) {
  async function loadAuthorizedRun(input: ChatWorkerLease) {
    const lease = {
      merchant_id: input.merchantId.toLowerCase(),
      chat_run_id: input.chatRunId.toLowerCase(),
      lease_token: input.leaseToken.toLowerCase(),
    };
    const run = await findLeasedChatRun(db, lease);

    if (!run) throw inactiveLease();

    const [session] = await Promise.all([
      findActiveUserSessionById(db, run.user_id, run.session_id),
      requireMerchantAccess(
        db,
        run.user_id,
        run.merchant_id,
        chatContract.createRun.config.access.roles,
      ),
    ]);

    if (!session) {
      throw new AppError("forbidden", "Chat access is no longer available.");
    }

    return { lease, run };
  }

  async function start(input: ChatWorkerLease): Promise<ChatWorkerStartResponse> {
    const { lease, run } = await loadAuthorizedRun(input);
    const scope = {
      userId: run.user_id,
      merchantId: run.merchant_id,
      sessionId: run.session_id,
    };
    const request = await encryption.decryptRequest(
      { ...scope, chatRunId: run.id },
      run.request_encrypted,
    );

    if (!(await hasChatRunLease(db, lease))) throw inactiveLease();

    return ChatWorkerStartResponseSchema.parse({
      ...request,
      scope: {
        userId: scope.userId,
        merchantId: scope.merchantId,
        toolToken: grants.issue(scope, "chat"),
      },
    });
  }

  async function reportProgress(input: ChatWorkerProgressBody): Promise<AcknowledgedResponse> {
    const { lease, run } = await loadAuthorizedRun(input);

    if (!(await hasChatRunLease(db, lease))) throw inactiveLease();

    await progress?.write(
      {
        merchantId: run.merchant_id,
        chatRunId: run.id,
        userId: run.user_id,
        sessionId: run.session_id,
        attempt: run.attempts,
      },
      {
        type: "chat.run.progress",
        data: {
          chatRunId: run.id,
          attempt: run.attempts,
          sequence: input.sequence,
          text: input.text,
        },
      },
    );

    return { accepted: true };
  }

  return { start, reportProgress };
}
