import type { ChatActionRef, ChatRunProgressEvent, ChatRunResponse } from "@atlas/contract";
import { ChatRunParamsSchema, ChatRunProgressEventSchema, chatContract } from "@atlas/contract";
import type { DatabaseClient, StoredChatRun } from "@atlas/db";
import { findActiveUserSessionById, findUserChatRun, hasChatRunLease } from "@atlas/db";
import type { ChatProgressStore, ChatRunEncryption } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantRead } from "../merchants/access/index.js";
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

  async function loadRun(
    context: AuthContext | null,
    chatRunId: string,
    client: DatabaseClient = db,
  ): Promise<StoredChatRun> {
    const access = requireChatSessionActor(context);

    await authorizeMerchantRead(client, access, chatContract.getRun.config.access);

    const { user, session } = access.principal;

    if (!(await findActiveUserSessionById(client, user.id, session.id))) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const params = ChatRunParamsSchema.safeParse({
      merchantId: access.scope.merchant_id,
      chatRunId,
    });

    if (!params.success) {
      throw new AppError("validation_error", "Invalid chat run identifier.");
    }

    const run = await findUserChatRun(client, {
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

  async function getRunAction(
    context: AuthContext | null,
    ref: ChatActionRef,
    client: DatabaseClient = db,
  ) {
    const run = await toRunDto(await loadRun(context, ref.chatRunId, client));
    const action = run.result?.actions[ref.actionIndex];

    if (!action) {
      throw new AppError("not_found", "Chat proposal not found.");
    }

    return { chatRunId: run.id, actionIndex: ref.actionIndex, action };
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

  return { getRun, getRunAction, getRunStreamState };
}

export type ChatReadService = ReturnType<typeof createChatReadService>;
