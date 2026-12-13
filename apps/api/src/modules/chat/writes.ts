import { createHash, randomUUID } from "node:crypto";
import type {
  ChatActionRef,
  ChatRunResponse,
  CreateChatRunBody,
  EnableChatMoneyRuleResponse,
  ProcessChatRunPayload,
} from "@atlas/contract";
import {
  ChatActionRefSchema,
  ChatRunResponseSchema,
  CreateChatRunBodySchema,
  chatContract,
  EnableChatMoneyRuleResponseSchema,
  LocaleSchema,
} from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import {
  appendAuditLog,
  findActiveUserSessionById,
  findEarmarkById,
  findMoneyRuleById,
  findWalletById,
  insertChatRun,
  insertMoneyRule,
} from "@atlas/db";
import type { ChatRunEncryption } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantWrite } from "../merchants/access/index.js";
import { requireChatSessionActor } from "./access.js";
import { createChatRunMapper } from "./mappers.js";
import type { ChatReadService } from "./reads.js";

function ruleIdForChatAction(merchantId: string, ref: ChatActionRef): string {
  const hash = createHash("sha256")
    .update(`atlas:chat-money-rule:v1:${merchantId}:${ref.chatRunId}:${ref.actionIndex}`)
    .digest("hex");

  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `8${hash.slice(13, 16)}`,
    `8${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join("-");
}

export interface ChatWriteServiceOptions {
  db: DatabaseClient;
  encryption: ChatRunEncryption;
  enqueueProcessing(trx: DatabaseTransaction, payload: ProcessChatRunPayload): Promise<void>;
}

export function createChatWriteService({
  db,
  encryption,
  enqueueProcessing,
  getRunAction,
}: ChatWriteServiceOptions & Pick<ChatReadService, "getRunAction">) {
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
      path: route.url.replace(":merchantId", access.scope.merchant_id),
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
        // The row is inserted with the default encryption version.
        const encrypted = await encryption.encryptRequest(
          {
            merchantId: access.scope.merchant_id,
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
          chatRunId: run.id,
        });
        return { run: await toRunDto(run) };
      },
    });
  }

  async function enableMoneyRule(
    context: AuthContext | null,
    body: ChatActionRef,
    key: string,
  ): Promise<EnableChatMoneyRuleResponse> {
    const access = requireChatSessionActor(context);
    const parsed = ChatActionRefSchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid chat proposal.");

    const { user, session } = access.principal;
    const ref = { ...parsed.data, chatRunId: parsed.data.chatRunId.toLowerCase() };
    const route = chatContract.enableMoneyRule;
    const ruleId = ruleIdForChatAction(access.scope.merchant_id, ref);
    const target = { ...access.scope, rule_id: ruleId };

    return executeIdempotently({
      db,
      scope: { user_id: user.id },
      key,
      method: route.method,
      path: route.url.replace(":merchantId", target.merchant_id),
      body: ref,
      responseCode: 200,
      responseSchema: EnableChatMoneyRuleResponseSchema,
      authorize: async (trx) => {
        await authorizeMerchantWrite(trx, access, route.config.access);
        if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
          throw new AppError("unauthorized", "Authentication failed.");
        }
      },
      execute: async (trx) => {
        const { action } = await getRunAction(context, ref, trx);
        if (action.type !== "money_rule_proposal") {
          throw new AppError("validation_error", "This chat action is not a money rule proposal.");
        }

        const existing = await findMoneyRuleById(trx, target);
        if (existing) {
          if (!existing.enabled) {
            throw new AppError(
              "conflict",
              "This proposal was already approved and its rule is disabled.",
            );
          }
          return { ruleId, enabled: true };
        }

        const { definition } = action;
        const { trigger, action: earmarkAction } = definition;
        if (trigger.type !== "payment.succeeded" || earmarkAction.type !== "set_earmark") {
          throw new AppError("validation_error", "This money rule is unavailable.");
        }

        const earmark = await findEarmarkById(trx, {
          ...access.scope,
          earmark_id: earmarkAction.earmarkId,
        });
        if (!earmark || earmark.archived_at !== null) {
          throw new AppError("not_found", "Active earmark not found.");
        }
        if (
          trigger.walletId !== undefined &&
          trigger.walletId.toLowerCase() !== earmark.wallet_id
        ) {
          throw new AppError("conflict", "The proposed account does not match the earmark.");
        }

        const wallet = await findWalletById(trx, {
          ...access.scope,
          wallet_id: earmark.wallet_id,
          currency: earmark.currency,
        });
        if (wallet?.status !== "active") {
          throw new AppError("conflict", "The earmark account is unavailable.");
        }

        const rule = await insertMoneyRule(trx, { ...target, definition, enabled: true });
        if (!rule) throw new AppError("conflict", "The rule could not be enabled.");

        await appendAuditLog(trx, {
          ...access.scope,
          actor: access.actor,
          action: "money_rule.enabled",
          target: { kind: "money_rule", id: rule.id },
          metadata: {
            chat_action: { chat_run_id: ref.chatRunId, action_index: ref.actionIndex },
          },
        });

        return { ruleId: rule.id, enabled: true };
      },
    });
  }

  return { createRun, enableMoneyRule };
}

export type ChatWriteService = ReturnType<typeof createChatWriteService>;
