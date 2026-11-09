import { randomUUID } from "node:crypto";
import {
  type AccessPolicy,
  type BankAccountListResponse,
  type BankAccountResponse,
  BankAccountResponseSchema,
  bankAccountsContract,
  type CreateBankAccountBody,
  CreateBankAccountBodySchema,
  type ListBankAccountsQuery,
  ListBankAccountsQuerySchema,
  MerchantParamsSchema,
  UuidSchema,
} from "@software/contract";
import {
  type BankAccount,
  type BankAccountTarget,
  appendAuditLog,
  createBankAccount,
  type DatabaseClient,
  disableBankAccount,
  findBankAccountById,
  listMerchantBankAccounts,
  setDefaultBankAccount,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import { bankAccountRibEncryptionOptions } from "./encryption.js";
import { toBankAccountDto } from "./mappers.js";
import type { AccountsServiceOptions } from "./types.js";

type MerchantPolicy = Extract<
  AccessPolicy,
  { kind: "merchant" }
>;

type Mutation = "setDefault" | "disable";

function requireActor(
  context: AuthContext | null,
  policy: MerchantPolicy,
) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((role) => role === merchant.role)
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to manage bank accounts.",
    );
  }

  const parsed = MerchantParamsSchema.safeParse({
    merchantId: merchant.merchantId,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant access is required.",
    );
  }

  return {
    userId: principal.user.id,
    merchantId: parsed.data.merchantId.toLowerCase(),
  };
}

function parseAccountId(
  value: string,
  message: string,
): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function parseCreateBody(
  body: CreateBankAccountBody,
): CreateBankAccountBody {
  const parsed = CreateBankAccountBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid bank account details.",
    );
  }

  const bankName = parsed.data.bankName?.trim();

  if (bankName === "") {
    throw new AppError(
      "validation_error",
      "Bank name must not be blank.",
    );
  }

  return {
    holderName: parsed.data.holderName.trim(),
    rib: parsed.data.rib,
    ...(bankName === undefined ? {} : { bankName }),
  };
}

async function loadAccount(
  db: DatabaseClient,
  target: BankAccountTarget,
): Promise<BankAccount> {
  const account = await findBankAccountById(db, target);

  if (!account) {
    throw new AppError(
      "not_found",
      "Bank account not found.",
    );
  }

  return account;
}

export function createAccountsService({
  db,
  encryptor,
}: AccountsServiceOptions) {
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
        await lockMerchantAccess(
          trx,
          actor.userId,
          actor.merchantId,
          route.config.access.roles,
        );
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
          throw new Error(
            "The bank account could not be created",
          );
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

  async function list(
    context: AuthContext | null,
    query: ListBankAccountsQuery,
  ): Promise<BankAccountListResponse> {
    const actor = requireActor(
      context,
      bankAccountsContract.list.config.access,
    );

    const parsed = ListBankAccountsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid bank account filters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseAccountId(
            parsed.data.cursor,
            "Invalid bank account cursor.",
          );

    if (
      cursor !== undefined &&
      !(await findBankAccountById(db, {
        merchant_id: actor.merchantId,
        bank_account_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid bank account cursor.",
      );
    }

    const page = await listMerchantBankAccounts(db, {
      merchant_id: actor.merchantId,
      include_disabled: parsed.data.includeDisabled === "true",
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_bank_account_id: cursor }),
    });

    return {
      items: page.items.map(toBankAccountDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    accountId: string,
  ): Promise<BankAccountResponse> {
    const actor = requireActor(
      context,
      bankAccountsContract.get.config.access,
    );

    const account = await loadAccount(db, {
      merchant_id: actor.merchantId,
      bank_account_id: parseAccountId(
        accountId,
        "Invalid bank account identifier.",
      ),
    });

    return { bankAccount: toBankAccountDto(account) };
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
      bank_account_id: parseAccountId(
        accountId,
        "Invalid bank account identifier.",
      ),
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
        await lockMerchantAccess(
          trx,
          actor.userId,
          target.merchant_id,
          route.config.access.roles,
        );
      },

      execute: async (trx) => {
        const before = await loadAccount(trx, target);

        if (operation === "setDefault") {
          if (before.disabled_at !== null) {
            throw new AppError(
              "conflict",
              "A disabled bank account cannot be the default.",
            );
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
          throw new AppError(
            "conflict",
            "The bank account changed. Refresh and try again.",
          );
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actor.userId },
          action:
            operation === "setDefault"
              ? "bank_account.default_changed"
              : "bank_account.disabled",
          target: { kind: "bank_account", id: account.id },
        });

        return { bankAccount: toBankAccountDto(account) };
      },
    });
  }

  return {
    create,
    list,
    get,
    setDefault: (
      context: AuthContext | null,
      accountId: string,
      key: string,
    ) => mutate("setDefault", context, accountId, key),
    disable: (
      context: AuthContext | null,
      accountId: string,
      key: string,
    ) => mutate("disable", context, accountId, key),
  };
}

export type AccountsService = ReturnType<
  typeof createAccountsService
>;