import {
  type ChatWorkerLease,
  type ChatWorkerStartResponse,
  ChatWorkerStartResponseSchema,
  chatContract,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findLeasedChatRun,
  hasChatRunLease,
} from "@atlas/db";
import type { ChatRunEncryption } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { requireMerchantAccess } from "../merchants/access/index.js";
import type { ChatGrants } from "./grants.js";

interface ChatWorkerServiceOptions {
  db: DatabaseClient;
  encryption: Pick<ChatRunEncryption, "decryptRequest">;
  grants: Pick<ChatGrants, "issue">;
}

function inactiveLease(): AppError {
  return new AppError("conflict", "Chat run lease is no longer active.");
}

export function createChatWorkerService({ db, encryption, grants }: ChatWorkerServiceOptions) {
  async function start(input: ChatWorkerLease): Promise<ChatWorkerStartResponse> {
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

  return { start };
}
