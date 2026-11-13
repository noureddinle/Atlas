import {
  type AccountListResponse,
  type AccountResponse,
  accountsContract,
  type ListAccountsQuery,
  ListAccountsQuerySchema,
} from "@software/contract";
import { type DatabaseClient, findAccountById, listMerchantAccounts } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireActor } from "./access.js";
import { toAccountDto } from "./mappers.js";
import { loadAccount } from "./resources.js";
import { parseAccountId } from "./validation.js";

export interface AccountsReadServiceOptions {
  db: DatabaseClient;
}

export function createAccountsReadService({ db }: AccountsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListAccountsQuery,
  ): Promise<AccountListResponse> {
    const actor = requireActor(context, accountsContract.list.config.access);

    const parsed = ListAccountsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid bank account filters.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseAccountId(parsed.data.cursor, "Invalid bank account cursor.");

    if (
      cursor !== undefined &&
      !(await findAccountById(db, {
        merchant_id: actor.merchantId,
        account_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid bank account cursor.");
    }

    const page = await listMerchantAccounts(db, {
      merchant_id: actor.merchantId,
      include_disabled: parsed.data.includeDisabled === "true",
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_account_id: cursor }),
    });

    return {
      items: page.items.map(toAccountDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(context: AuthContext | null, accountId: string): Promise<AccountResponse> {
    const actor = requireActor(context, accountsContract.get.config.access);

    const account = await loadAccount(db, {
      merchant_id: actor.merchantId,
      account_id: parseAccountId(accountId, "Invalid bank account identifier."),
    });

    return { account: toAccountDto(account) };
  }

  return { list, get };
}

export type AccountsReadService = ReturnType<typeof createAccountsReadService>;
