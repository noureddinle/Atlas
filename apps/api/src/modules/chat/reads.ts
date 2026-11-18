import type { ChatRunProgressEvent, ChatRunResponse } from "@software/contract";
import { ChatRunParamsSchema, ChatRunProgressEventSchema, chatContract } from "@software/contract";
import type { DatabaseClient, StoredChatRun } from "@software/db";
import { findActiveUserSessionById, findUserChatRun, hasChatRunLease } from "@software/db";
import type { ChatProgressStore, ChatRunEncryption } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead } from "../../middleware/index.js";
import { requireChatSessionActor } from "./access.js";
import { createChatRunMapper } from "./mappers.js";

export interface ChatReadServiceOptions {
  db: DatabaseClient;
  encryption: ChatRunEncryption;
  progress?: Pick<ChatProgressStore, "read">;
}

export interface ChatRunStreamState {
  snapshot: ChatRunResponse;
  progress: ChatRunProgressEvent | null;
}

export function createChatReadService({ db, encryption, progress }: ChatReadServiceOptions) {
  const toRunDto = createChatRunMapper(encryption);

  async function loadRun(context: AuthContext | null, chatRunId: string): Promise<StoredChatRun> {
    const access = requireChatSessionActor(context);

    await authorizeMerchantRead(db, access, chatContract.getRun.config.access);

    const { user, session } = access.principal;

    if (!(await findActiveUserSessionById(db, user.id, session.id))) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const params = ChatRunParamsSchema.safeParse({
      merchantId: access.scope.merchant_id,
      mode: access.scope.mode,
      chatRunId,
    });

    if (!params.success) {
      throw new AppError("validation_error", "Invalid chat run identifier.");
    }

    const run = await findUserChatRun(db, {
      ...access.scope,
      chat_run_id: params.data.chatRunId.toLowerCase(),
      user_id: user.id,
    });

    if (!run) {
      throw new AppError("not_found", "Chat run not found.");
    }

    return run;
  }

  async function getRun(context: AuthContext | null, chatRunId: string): Promise<ChatRunResponse> {
    return {
      run: await toRunDto(await loadRun(context, chatRunId)),
    };
  }

  async function getRunStreamState(
    context: AuthContext | null,
    chatRunId: string,
    signal?: AbortSignal,
  ): Promise<ChatRunStreamState> {
    signal?.throwIfAborted();

    const run = await loadRun(context, chatRunId);
    signal?.throwIfAborted();

    const state: ChatRunStreamState = {
      snapshot: { run: await toRunDto(run) },
      progress: null,
    };

    signal?.throwIfAborted();

    if (!progress || run.status !== "running" || !run.lease_token) {
      return state;
    }

    const lease = {
      merchant_id: run.merchant_id,
      mode: run.mode,
      chat_run_id: run.id,
      lease_token: run.lease_token,
    };

    const held = await hasChatRunLease(db, lease);
    signal?.throwIfAborted();

    if (!held) return state;

    let cached: unknown;

    try {
      cached = await progress.read({
        merchantId: run.merchant_id,
        mode: run.mode,
        chatRunId: run.id,
        userId: run.user_id,
        sessionId: run.session_id,
        attempt: run.attempts,
      });
    } catch {
      signal?.throwIfAborted();
      return state;
    }

    signal?.throwIfAborted();

    const parsed = ChatRunProgressEventSchema.safeParse(cached);

    if (
      !parsed.success ||
      parsed.data.data.chatRunId.toLowerCase() !== run.id.toLowerCase() ||
      parsed.data.data.attempt !== run.attempts
    ) {
      return state;
    }

    const stillHeld = await hasChatRunLease(db, lease);
    signal?.throwIfAborted();

    if (stillHeld) {
      state.progress = parsed.data;
    }

    return state;
  }

  return { getRun, getRunStreamState };
}

export type ChatReadService = ReturnType<typeof createChatReadService>;
