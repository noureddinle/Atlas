import {
  type CreatePotTransferBody,
  type PotTransferResponse,
  PotTransferResponseSchema,
  potsContract,
} from "@atlas/contract";
import {
  cancelPotTransferRequest,
  type DatabaseClient,
  type DatabaseTransaction,
  type PotTarget,
  type PotTransferTarget,
  requestPotTransfer,
} from "@atlas/db";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { authorizePotWrite, requirePotActor } from "../access.js";
import { throwPotError } from "../errors.js";
import { toPotTransferDto } from "../mappers.js";
import {
  parseCreatePotTransfer,
  parsePotUuid,
} from "../validation.js";

export interface PotTransfersWriteServiceOptions {
  db: DatabaseClient;
  enqueueProcessing(
    trx: DatabaseTransaction,
    target: PotTransferTarget,
  ): Promise<void>;
}

export function createPotTransfersWriteService({
  db,
  enqueueProcessing,
}: PotTransfersWriteServiceOptions) {
  async function createTransfer(
    context: AuthContext | null,
    potId: string,
    body: CreatePotTransferBody,
    key: string,
  ): Promise<PotTransferResponse> {
    const access = requirePotActor(context);
    const target: PotTarget = {
      ...access.scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    };
    const input = parseCreatePotTransfer(body);
    const route = potsContract.createTransfer;

    try {
      return await executeIdempotently<PotTransferResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":potId", target.pot_id),
        body: input,
        responseCode: 201,
        responseSchema: PotTransferResponseSchema,
        authorize: (trx) => authorizePotWrite(trx, access, "createTransfer"),
        execute: async (trx) => {
          const result = await requestPotTransfer(trx, {
            ...target,
            actor: access.actor,
            direction: input.direction,
            amount_minor: BigInt(input.amountMinor),
            idempotency_key: key,
          });

          if (!result.replayed) {
            await enqueueProcessing(trx, {
              ...target,
              pot_transfer_id: result.transfer.id,
            });
          }

          return { transfer: toPotTransferDto(result.transfer) };
        },
      });
    } catch (error) {
      throwPotError(error);
    }
  }

  async function cancelTransfer(
    context: AuthContext | null,
    potId: string,
    transferId: string,
    key: string,
  ): Promise<PotTransferResponse> {
    const access = requirePotActor(context);
    const target: PotTransferTarget = {
      ...access.scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
      pot_transfer_id: parsePotUuid(
        transferId,
        "Invalid pot transfer identifier.",
      ),
    };
    const route = potsContract.cancelTransfer;

    try {
      return await executeIdempotently<PotTransferResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":potId", target.pot_id)
          .replace(":transferId", target.pot_transfer_id),
        body: {},
        responseCode: 200,
        responseSchema: PotTransferResponseSchema,
        authorize: (trx) => authorizePotWrite(trx, access, "cancelTransfer"),
        execute: async (trx) => {
          const result = await cancelPotTransferRequest(trx, {
            ...target,
            actor: access.actor,
          });

          return { transfer: toPotTransferDto(result.transfer) };
        },
      });
    } catch (error) {
      throwPotError(error);
    }
  }

  return { createTransfer, cancelTransfer };
}

export type PotTransfersWriteService =
  ReturnType<typeof createPotTransfersWriteService>;