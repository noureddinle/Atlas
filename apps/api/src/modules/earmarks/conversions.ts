import {
  type ConvertEarmarkToPotBody,
  type ConvertEarmarkToPotResponse,
  ConvertEarmarkToPotResponseSchema,
  earmarksContract,
} from "@atlas/contract";
import {
  convertEarmarkToPot,
  type DatabaseClient,
  type DatabaseTransaction,
  EarmarkError,
  type EarmarkTarget,
  type PotTransferTarget,
} from "@atlas/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantWrite } from "../merchants/access/index.js";
import { throwPotError } from "../pots/errors.js";
import { toPotTransferDto } from "../pots/mappers.js";
import { authorizeEarmarkWrite, requireEarmarkActor } from "./access.js";
import { throwEarmarkError } from "./errors.js";
import { toEarmarkDto } from "./mappers.js";
import {
  parseConvertEarmarkToPot,
  parseEarmarkUuid,
} from "./validation.js";

export interface EarmarkConversionsServiceOptions {
  db: DatabaseClient;
  enqueueProcessing(
    trx: DatabaseTransaction,
    target: PotTransferTarget,
  ): Promise<void>;
}

export function createEarmarkConversionsService({
  db,
  enqueueProcessing,
}: EarmarkConversionsServiceOptions) {
  async function convertToPot(
    context: AuthContext | null,
    earmarkId: string,
    body: ConvertEarmarkToPotBody,
    key: string,
  ): Promise<ConvertEarmarkToPotResponse> {
    const access = requireEarmarkActor(context);
    const target: EarmarkTarget = {
      ...access.scope,
      earmark_id: parseEarmarkUuid(earmarkId, "Invalid earmark identifier."),
    };
    const input = parseConvertEarmarkToPot(body);
    const route = earmarksContract.convertToPot;

    try {
      return await executeIdempotently<ConvertEarmarkToPotResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":earmarkId", target.earmark_id),
        body: input,
        responseCode: 201,
        responseSchema: ConvertEarmarkToPotResponseSchema,
        authorize: async (trx) => {
          await authorizeMerchantWrite(trx, access, route.config.access);
          await authorizeEarmarkWrite(trx, access, "update");
        },
        execute: async (trx) => {
          const result = await convertEarmarkToPot(trx, {
            ...target,
            pot_id: input.potId,
            idempotency_key: key,
            actor: access.actor,
          });

          if (!result.replayed) {
            await enqueueProcessing(trx, {
              merchant_id: result.transfer.merchant_id,
              pot_id: result.transfer.pot_id,
              pot_transfer_id: result.transfer.id,
            });
          }

          return {
            earmark: toEarmarkDto(result.earmark),
            transfer: toPotTransferDto(result.transfer),
          };
        },
      });
    } catch (error) {
      if (error instanceof EarmarkError) {
        throwEarmarkError(error);
      }

      throwPotError(error);
    }
  }

  return { convertToPot };
}

export type EarmarkConversionsService =
  ReturnType<typeof createEarmarkConversionsService>;