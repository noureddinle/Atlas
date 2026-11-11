import {
  type BankAccountListResponse,
  type BankAccountResponse,
  bankAccountsContract,
  type ListBankAccountsQuery,
  ListBankAccountsQuerySchema,
} from "@software/contract";
import { type DatabaseClient, findBankAccountById, listMerchantBankAccounts } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireActor } from "./access.js";
import { toBankAccountDto } from "./mappers.js";
import { loadAccount } from "./resources.js";
import { parseAccountId } from "./validation.js";

export interface AccountsReadServiceOptions {
  db: DatabaseClient;
}

export function createAccountsReadService({ db }: AccountsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListBankAccountsQuery,
  ): Promise<BankAccountListResponse> {
    const actor = requireActor(context, bankAccountsContract.list.config.access);

    const parsed = ListBankAccountsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid bank account filters.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseAccountId(parsed.data.cursor, "Invalid bank account cursor.");

    if (
      cursor !== undefined &&
      !(await findBankAccountById(db, {
        merchant_id: actor.merchantId,
        bank_account_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid bank account cursor.");
    }

    const page = await listMerchantBankAccounts(db, {
      merchant_id: actor.merchantId,
      include_disabled: parsed.data.includeDisabled === "true",
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_bank_account_id: cursor }),
    });

    return {
      items: page.items.map(toBankAccountDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(context: AuthContext | null, accountId: string): Promise<BankAccountResponse> {
    const actor = requireActor(context, bankAccountsContract.get.config.access);

    const account = await loadAccount(db, {
      merchant_id: actor.merchantId,
      bank_account_id: parseAccountId(accountId, "Invalid bank account identifier."),
    });

    return { bankAccount: toBankAccountDto(account) };
  }

  return { list, get };
}

export type AccountsReadService = ReturnType<typeof createAccountsReadService>;
