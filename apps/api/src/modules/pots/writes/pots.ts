import {
  type CreatePotBody,
  type PotResponse,
  PotResponseSchema,
  potsContract,
  type UpdatePotBody,
} from "@atlas/contract";
import {
  closePot,
  createPot,
  type DatabaseClient,
  type DatabaseTransaction,
  type PotTarget,
  updatePot,
} from "@atlas/db";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { authorizePotWrite, requirePotActor } from "../access.js";
import { throwPotError } from "../errors.js";
import { toPotDto } from "../mappers.js";
import {
  parseCreatePot,
  parsePotUuid,
  parseUpdatePot,
} from "../validation.js";

export interface PotsWriteServiceOptions {
  db: DatabaseClient;
  enqueueOpening(trx: DatabaseTransaction, target: PotTarget): Promise<void>;
}

export function createPotsWriteService({
  db,
  enqueueOpening,
}: PotsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreatePotBody,
    key: string,
  ): Promise<PotResponse> {
    const access = requirePotActor(context);
    const input = parseCreatePot(body);
    const route = potsContract.create;

    try {
      return await executeIdempotently<PotResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: PotResponseSchema,
        authorize: (trx) => authorizePotWrite(trx, access, "create"),
        execute: async (trx) => {
          const pot = await createPot(trx, {
            ...access.scope,
            actor: access.actor,
            wallet_id: input.walletId,
            name: input.name,
            target_amount_minor:
              input.targetAmountMinor == null
                ? null
                : BigInt(input.targetAmountMinor),
          });

          await enqueueOpening(trx, {
            ...access.scope,
            pot_id: pot.id,
          });

          return { pot: toPotDto(pot) };
        },
      });
    } catch (error) {
      throwPotError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    potId: string,
    body: UpdatePotBody,
    key: string,
  ): Promise<PotResponse> {
    const access = requirePotActor(context);
    const target: PotTarget = {
      ...access.scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    };
    const input = parseUpdatePot(body);
    const route = potsContract.update;

    try {
      return await executeIdempotently<PotResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":potId", target.pot_id),
        body: input,
        responseCode: 200,
        responseSchema: PotResponseSchema,
        authorize: (trx) => authorizePotWrite(trx, access, "update"),
        execute: async (trx) => {
          const pot = await updatePot(trx, {
            ...target,
            actor: access.actor,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.targetAmountMinor === undefined
              ? {}
              : {
                  target_amount_minor:
                    input.targetAmountMinor === null
                      ? null
                      : BigInt(input.targetAmountMinor),
                }),
          });

          return { pot: toPotDto(pot) };
        },
      });
    } catch (error) {
      throwPotError(error);
    }
  }

  async function close(
    context: AuthContext | null,
    potId: string,
    key: string,
  ): Promise<PotResponse> {
    const access = requirePotActor(context);
    const target: PotTarget = {
      ...access.scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    };
    const route = potsContract.close;

    try {
      return await executeIdempotently<PotResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":potId", target.pot_id),
        body: {},
        responseCode: 200,
        responseSchema: PotResponseSchema,
        authorize: (trx) => authorizePotWrite(trx, access, "close"),
        execute: async (trx) => {
          const pot = await closePot(trx, {
            ...target,
            actor: access.actor,
          });

          return { pot: toPotDto(pot) };
        },
      });
    } catch (error) {
      throwPotError(error);
    }
  }

  return { create, update, close };
}

export type PotsWriteService = ReturnType<typeof createPotsWriteService>;