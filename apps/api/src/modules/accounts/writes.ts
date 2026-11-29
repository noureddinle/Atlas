import {
  type AccountResponse,
  AccountResponseSchema,
  accountsContract,
  type CreatePotAccountBody,
  type UpdatePotAccountBody,
} from "@atlas/contract";
import {
  closePot,
  createPot,
  type DatabaseClient,
  type DatabaseTransaction,
  findAccount,
  findAccountRoute,
  type PotTarget,
  updatePot,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeAccountWrite, requireAccountActor } from "./access.js";
import { throwAccountError } from "./errors.js";
import { toAccountDto } from "./mappers.js";
import { parseAccountUuid, parseCreatePotAccount, parseUpdatePotAccount } from "./validation.js";

export interface AccountsWriteServiceOptions {
  db: DatabaseClient;
  /** Partner opening and closure run in the worker after this transaction commits. */
  enqueueOpening(trx: DatabaseTransaction, target: PotTarget): Promise<void>;
  enqueueClosure(trx: DatabaseTransaction, target: PotTarget): Promise<void>;
}

async function accountResponse(
  trx: DatabaseTransaction,
  target: PotTarget,
): Promise<AccountResponse> {
  const account = await findAccount(trx, {
    merchant_id: target.merchant_id,
    account_id: target.pot_id,
  });
  if (!account) throw new AppError("not_found", "Account not found.");
  return { account: toAccountDto(account) };
}

/** Only pot accounts are created, renamed or closed through this API. */
async function requirePotAccount(trx: DatabaseTransaction, target: PotTarget): Promise<void> {
  const route = await findAccountRoute(trx, {
    merchant_id: target.merchant_id,
    account_id: target.pot_id,
  });
  if (!route) throw new AppError("not_found", "Account not found.");
  if (route.pot_id === null) {
    throw new AppError("conflict", "Main accounts are managed through the business account.");
  }
}

export function createAccountsWriteService({
  db,
  enqueueOpening,
  enqueueClosure,
}: AccountsWriteServiceOptions) {
  async function createPotAccount(
    context: AuthContext | null,
    body: CreatePotAccountBody,
    key: string,
  ): Promise<AccountResponse> {
    const access = requireAccountActor(context);
    const input = parseCreatePotAccount(body);
    const route = accountsContract.createPot;

    try {
      return await executeIdempotently<AccountResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: AccountResponseSchema,
        authorize: (trx) => authorizeAccountWrite(trx, access, "createPot"),
        execute: async (trx) => {
          const pot = await createPot(trx, {
            ...access.scope,
            actor: access.actor,
            wallet_id: input.mainAccountId,
            name: input.name,
            target_amount_minor:
              input.targetAmountMinor == null ? null : BigInt(input.targetAmountMinor),
          });
          const target = { ...access.scope, pot_id: pot.id };

          await enqueueOpening(trx, target);
          return accountResponse(trx, target);
        },
      });
    } catch (error) {
      throwAccountError(error);
    }
  }

  async function updatePotAccount(
    context: AuthContext | null,
    accountId: string,
    body: UpdatePotAccountBody,
    key: string,
  ): Promise<AccountResponse> {
    const access = requireAccountActor(context);
    const target: PotTarget = {
      ...access.scope,
      pot_id: parseAccountUuid(accountId, "Invalid account identifier."),
    };
    const input = parseUpdatePotAccount(body);
    const route = accountsContract.updatePot;

    try {
      return await executeIdempotently<AccountResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":accountId", target.pot_id),
        body: input,
        responseCode: 200,
        responseSchema: AccountResponseSchema,
        authorize: (trx) => authorizeAccountWrite(trx, access, "updatePot"),
        execute: async (trx) => {
          await requirePotAccount(trx, target);
          await updatePot(trx, {
            ...target,
            actor: access.actor,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.targetAmountMinor === undefined
              ? {}
              : {
                  target_amount_minor:
                    input.targetAmountMinor === null ? null : BigInt(input.targetAmountMinor),
                }),
          });

          return accountResponse(trx, target);
        },
      });
    } catch (error) {
      throwAccountError(error);
    }
  }

  async function closePotAccount(
    context: AuthContext | null,
    accountId: string,
    key: string,
  ): Promise<AccountResponse> {
    const access = requireAccountActor(context);
    const target: PotTarget = {
      ...access.scope,
      pot_id: parseAccountUuid(accountId, "Invalid account identifier."),
    };
    const route = accountsContract.closePot;

    try {
      return await executeIdempotently<AccountResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":accountId", target.pot_id),
        body: {},
        responseCode: 200,
        responseSchema: AccountResponseSchema,
        authorize: (trx) => authorizeAccountWrite(trx, access, "closePot"),
        execute: async (trx) => {
          await requirePotAccount(trx, target);
          const result = await closePot(trx, { ...target, actor: access.actor });

          // An active pot closes only after the partner confirms its closure.
          if (result.closure_requested) await enqueueClosure(trx, target);

          return accountResponse(trx, target);
        },
      });
    } catch (error) {
      throwAccountError(error);
    }
  }

  return { createPotAccount, updatePotAccount, closePotAccount };
}
