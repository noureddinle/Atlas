import { randomUUID } from "node:crypto";
import {
  type AccountResponse,
  AccountResponseSchema,
  accountsContract,
  type CreateAccountBody,
  CreateAccountBodySchema,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import {
  type AccountTarget,
  appendAuditLog,
  createAccount,
  type DatabaseClient,
  disableAccount,
  setDefaultAccount,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";
import { requireActor } from "./access.js";
import { accountRibEncryptionOptions } from "./encryption.js";
import { toAccountDto } from "./mappers.js";
import { loadAccount } from "./resources.js";
import { parseAccountId } from "./validation.js";

export interface AccountsWriteServiceOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "encrypt">;
}

type Mutation = "setDefault" | "disable";

function parseCreateBody(body: CreateAccountBody): CreateAccountBody {
  const parsed = CreateAccountBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid bank account details.");
  }

  const bankName = parsed.data.bankName?.trim();

  if (bankName === "") {
    throw new AppError("validation_error", "Bank name must not be blank.");
  }

  return {
    holderName: parsed.data.holderName.trim(),
    rib: parsed.data.rib,
    ...(bankName === undefined ? {} : { bankName }),
  };
}

export function createAccountsWriteService({ db, encryptor }: AccountsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateAccountBody,
    key: string,
  ): Promise<AccountResponse> {
    const route = accountsContract.create;
    const actor = requireActor(context, route.config.access);
    const input = parseCreateBody(body);

    return executeIdempotently<AccountResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url.replace(":merchantId", actor.merchantId),
      body: input,
      responseCode: 201,
      responseSchema: AccountResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, route.config.access.roles);
      },

      execute: async (trx) => {
        const accountId = randomUUID();

        const ciphertext = await encryptor.encrypt(
          input.rib,
          accountRibEncryptionOptions({
            merchant_id: actor.merchantId,
            account_id: accountId,
          }),
        );

        const account = await createAccount(trx, {
          id: accountId,
          merchant_id: actor.merchantId,
          holder_name: input.holderName,
          bank_name: input.bankName ?? null,
          rib_encrypted: Buffer.from(ciphertext, "utf8"),
          rib_last4: input.rib.slice(-4),
        });

        if (!account) {
          throw new Error("The bank account could not be created");
        }

        await appendAuditLog(trx, {
          merchant_id: actor.merchantId,
          actor: { kind: "user", id: actor.userId },
          action: "account.created",
          target: { kind: "account", id: account.id },
        });

        return { account: toAccountDto(account) };
      },
    });
  }

  async function mutate(
    operation: Mutation,
    context: AuthContext | null,
    accountId: string,
    key: string,
  ): Promise<AccountResponse> {
    const route = accountsContract[operation];
    const actor = requireActor(context, route.config.access);

    const target: AccountTarget = {
      merchant_id: actor.merchantId,
      account_id: parseAccountId(accountId, "Invalid bank account identifier."),
    };

    return executeIdempotently<AccountResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", target.merchant_id)
        .replace(":accountId", target.account_id),
      body: {},
      responseCode: 200,
      responseSchema: AccountResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, target.merchant_id, route.config.access.roles);
      },

      execute: async (trx) => {
        const before = await loadAccount(trx, target);

        if (operation === "setDefault") {
          if (before.disabled_at !== null) {
            throw new AppError("conflict", "A disabled bank account cannot be the default.");
          }

          if (before.is_default) {
            return { account: toAccountDto(before) };
          }
        } else if (before.disabled_at !== null) {
          return { account: toAccountDto(before) };
        }

        const account =
          operation === "setDefault"
            ? await setDefaultAccount(trx, target)
            : await disableAccount(trx, target);

        if (!account) {
          throw new AppError("conflict", "The bank account changed. Refresh and try again.");
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actor.userId },
          action: operation === "setDefault" ? "account.default_changed" : "account.disabled",
          target: { kind: "account", id: account.id },
        });

        return { account: toAccountDto(account) };
      },
    });
  }

  return {
    create,
    setDefault: (context: AuthContext | null, accountId: string, key: string) =>
      mutate("setDefault", context, accountId, key),
    disable: (context: AuthContext | null, accountId: string, key: string) =>
      mutate("disable", context, accountId, key),
  };
}

export type AccountsWriteService = ReturnType<typeof createAccountsWriteService>;
