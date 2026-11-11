import { randomUUID } from "node:crypto";
import {
  type BankAccountResponse,
  BankAccountResponseSchema,
  bankAccountsContract,
  type CreateBankAccountBody,
  CreateBankAccountBodySchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import {
  appendAuditLog,
  type BankAccountTarget,
  createBankAccount,
  type DatabaseClient,
  disableBankAccount,
  setDefaultBankAccount,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { type AuthContext, lockMerchantAccess } from "../../middleware/index.js";
import { requireActor } from "./access.js";
import { bankAccountRibEncryptionOptions } from "./encryption.js";
import { toBankAccountDto } from "./mappers.js";
import { loadAccount } from "./resources.js";
import { parseAccountId } from "./validation.js";

export interface AccountsWriteServiceOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "encrypt">;
}

type Mutation = "setDefault" | "disable";

function parseCreateBody(body: CreateBankAccountBody): CreateBankAccountBody {
  const parsed = CreateBankAccountBodySchema.safeParse(body);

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
    body: CreateBankAccountBody,
    key: string,
  ): Promise<BankAccountResponse> {
    const route = bankAccountsContract.create;
    const actor = requireActor(context, route.config.access);
    const input = parseCreateBody(body);

    return executeIdempotently<BankAccountResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url.replace(":merchantId", actor.merchantId),
      body: input,
      responseCode: 201,
      responseSchema: BankAccountResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, route.config.access.roles);
      },

      execute: async (trx) => {
        const accountId = randomUUID();

        const ciphertext = await encryptor.encrypt(
          input.rib,
          bankAccountRibEncryptionOptions({
            merchant_id: actor.merchantId,
            bank_account_id: accountId,
          }),
        );

        const account = await createBankAccount(trx, {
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
          action: "bank_account.created",
          target: { kind: "bank_account", id: account.id },
        });

        return { bankAccount: toBankAccountDto(account) };
      },
    });
  }

  async function mutate(
    operation: Mutation,
    context: AuthContext | null,
    accountId: string,
    key: string,
  ): Promise<BankAccountResponse> {
    const route = bankAccountsContract[operation];
    const actor = requireActor(context, route.config.access);

    const target: BankAccountTarget = {
      merchant_id: actor.merchantId,
      bank_account_id: parseAccountId(accountId, "Invalid bank account identifier."),
    };

    return executeIdempotently<BankAccountResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", target.merchant_id)
        .replace(":bankAccountId", target.bank_account_id),
      body: {},
      responseCode: 200,
      responseSchema: BankAccountResponseSchema,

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
            return { bankAccount: toBankAccountDto(before) };
          }
        } else if (before.disabled_at !== null) {
          return { bankAccount: toBankAccountDto(before) };
        }

        const account =
          operation === "setDefault"
            ? await setDefaultBankAccount(trx, target)
            : await disableBankAccount(trx, target);

        if (!account) {
          throw new AppError("conflict", "The bank account changed. Refresh and try again.");
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actor.userId },
          action:
            operation === "setDefault" ? "bank_account.default_changed" : "bank_account.disabled",
          target: { kind: "bank_account", id: account.id },
        });

        return { bankAccount: toBankAccountDto(account) };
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
