import {
  type CreateEarmarkBody,
  type EarmarkResponse,
  EarmarkResponseSchema,
  earmarksContract,
  type UpdateEarmarkBody,
} from "@atlas/contract";
import {
  archiveEarmark,
  createEarmark,
  type DatabaseClient,
  type EarmarkTarget,
  updateEarmark,
} from "@atlas/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeEarmarkWrite, requireEarmarkActor } from "./access.js";
import { throwEarmarkError } from "./errors.js";
import { toEarmarkDto } from "./mappers.js";
import {
  parseCreateEarmark,
  parseEarmarkUuid,
  parseUpdateEarmark,
} from "./validation.js";

export interface EarmarksWriteServiceOptions {
  db: DatabaseClient;
}

export function createEarmarksWriteService({ db }: EarmarksWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateEarmarkBody,
    key: string,
  ): Promise<EarmarkResponse> {
    const access = requireEarmarkActor(context);
    const input = parseCreateEarmark(body);
    const route = earmarksContract.create;

    try {
      return await executeIdempotently<EarmarkResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: EarmarkResponseSchema,
        authorize: (trx) => authorizeEarmarkWrite(trx, access, "create"),
        execute: async (trx) => {
          const earmark = await createEarmark(trx, {
            ...access.scope,
            actor: access.actor,
            wallet_id: input.walletId,
            name: input.name,
            amount_minor: BigInt(input.amountMinor),
            target_amount_minor:
              input.targetAmountMinor == null ? null : BigInt(input.targetAmountMinor),
          });
          return { earmark: toEarmarkDto(earmark) };
        },
      });
    } catch (error) {
      throwEarmarkError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    earmarkId: string,
    body: UpdateEarmarkBody,
    key: string,
  ): Promise<EarmarkResponse> {
    const access = requireEarmarkActor(context);
    const target: EarmarkTarget = {
      ...access.scope,
      earmark_id: parseEarmarkUuid(earmarkId, "Invalid earmark identifier."),
    };
    const input = parseUpdateEarmark(body);
    const route = earmarksContract.update;

    try {
      return await executeIdempotently<EarmarkResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":earmarkId", target.earmark_id),
        body: input,
        responseCode: 200,
        responseSchema: EarmarkResponseSchema,
        authorize: (trx) => authorizeEarmarkWrite(trx, access, "update"),
        execute: async (trx) => {
          const earmark = await updateEarmark(trx, {
            ...target,
            actor: access.actor,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.amountMinor === undefined
              ? {}
              : { amount_minor: BigInt(input.amountMinor) }),
            ...(input.targetAmountMinor === undefined
              ? {}
              : {
                  target_amount_minor:
                    input.targetAmountMinor === null ? null : BigInt(input.targetAmountMinor),
                }),
          });
          return { earmark: toEarmarkDto(earmark) };
        },
      });
    } catch (error) {
      throwEarmarkError(error);
    }
  }

  async function archive(
    context: AuthContext | null,
    earmarkId: string,
    key: string,
  ): Promise<EarmarkResponse> {
    const access = requireEarmarkActor(context);
    const target: EarmarkTarget = {
      ...access.scope,
      earmark_id: parseEarmarkUuid(earmarkId, "Invalid earmark identifier."),
    };
    const route = earmarksContract.archive;

    try {
      return await executeIdempotently<EarmarkResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":earmarkId", target.earmark_id),
        body: {},
        responseCode: 200,
        responseSchema: EarmarkResponseSchema,
        authorize: (trx) => authorizeEarmarkWrite(trx, access, "archive"),
        execute: async (trx) => {
          const earmark = await archiveEarmark(trx, {
            ...target,
            actor: access.actor,
          });
          return { earmark: toEarmarkDto(earmark) };
        },
      });
    } catch (error) {
      throwEarmarkError(error);
    }
  }

  return { create, update, archive };
}

export type EarmarksWriteService = ReturnType<typeof createEarmarksWriteService>;