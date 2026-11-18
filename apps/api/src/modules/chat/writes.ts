import { randomUUID } from "node:crypto";
import type { ChatRunResponse, CreateChatRunBody, ProcessChatRunPayload } from "@software/contract";
import {
  ChatRunResponseSchema,
  CreateChatRunBodySchema,
  chatContract,
  LocaleSchema,
} from "@software/contract";
import type { DatabaseClient, DatabaseTransaction } from "@software/db";
import { findActiveUserSessionById, insertChatRun } from "@software/db";
import type { ChatRunEncryption } from "@software/infra";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite } from "../../middleware/index.js";
import { requireChatSessionActor } from "./access.js";
import { createChatRunMapper } from "./mappers.js";

export interface ChatWriteServiceOptions {
  db: DatabaseClient;
  encryption: ChatRunEncryption;
  enqueueProcessing(trx: DatabaseTransaction, payload: ProcessChatRunPayload): Promise<void>;
}

export function createChatWriteService({
  db,
  encryption,
  enqueueProcessing,
}: ChatWriteServiceOptions) {
  const toRunDto = createChatRunMapper(encryption);

  async function createRun(
    context: AuthContext | null,
    body: CreateChatRunBody,
    key: string,
  ): Promise<ChatRunResponse> {
    const access = requireChatSessionActor(context);
    const parsed = CreateChatRunBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid chat message.");
    const { user, session } = access.principal;
    const route = chatContract.createRun;

    return executeIdempotently({
      db,
      scope: { user_id: user.id },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", access.scope.merchant_id)
        .replace(":mode", access.scope.mode),
      body: parsed.data,
      responseCode: 202,
      responseSchema: ChatRunResponseSchema,
      authorize: async (trx) => {
        await authorizeMerchantWrite(trx, access, route.config.access);
        if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
          throw new AppError("unauthorized", "Authentication failed.");
        }
      },
      execute: async (trx) => {
        const id = randomUUID();
        const request = {
          ...parsed.data,
          locale: parsed.data.locale ?? LocaleSchema.parse(user.preferred_lang),
        };
        const encrypted = await encryption.encryptRequest(
          {
            merchantId: access.scope.merchant_id,
            mode: access.scope.mode,
            chatRunId: id,
            userId: user.id,
            sessionId: session.id,
          },
          request,
        );
        const run = await insertChatRun(trx, {
          ...access.scope,
          chat_run_id: id,
          user_id: user.id,
          session_id: session.id,
          request_encrypted: encrypted,
        });
        await enqueueProcessing(trx, {
          version: 1,
          merchantId: run.merchant_id,
          mode: run.mode,
          chatRunId: run.id,
        });
        return { run: await toRunDto(run) };
      },
    });
  }

  return { createRun };
}

export type ChatWriteService = ReturnType<typeof createChatWriteService>;
