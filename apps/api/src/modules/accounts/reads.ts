import type {
  AccountBalanceResponse,
  AccountListResponse,
  AccountResponse,
  ListAccountsQuery,
} from "@atlas/contract";
import { type DatabaseClient, findAccount, findAccountBalance, listAccounts } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeAccountRead } from "./access.js";
import { throwAccountError } from "./errors.js";
import { toAccountBalanceDto, toAccountDto } from "./mappers.js";
import { parseAccountQuery, parseAccountUuid } from "./validation.js";

export function createAccountsReadService({ db }: { db: DatabaseClient }) {
  async function list(
    context: AuthContext | null,
    query: ListAccountsQuery,
  ): Promise<AccountListResponse> {
    const scope = await authorizeAccountRead(db, context, "list");
    const input = parseAccountQuery(query);

    if (
      input.cursor !== undefined &&
      !(await findAccount(db, { ...scope, account_id: input.cursor }))
    ) {
      throw new AppError("validation_error", "Invalid account cursor.");
    }

    const page = await listAccounts(db, {
      ...scope,
      limit: input.limit,
      ...(input.kind === undefined ? {} : { kind: input.kind }),
      ...(input.cursor === undefined ? {} : { after_account_id: input.cursor }),
    });

    return { items: page.items.map(toAccountDto), nextCursor: page.next_cursor };
  }

  async function get(context: AuthContext | null, accountId: string): Promise<AccountResponse> {
    const scope = await authorizeAccountRead(db, context, "get");
    const account = await findAccount(db, {
      ...scope,
      account_id: parseAccountUuid(accountId, "Invalid account identifier."),
    });

    if (!account) throw new AppError("not_found", "Account not found.");

    return { account: toAccountDto(account) };
  }

  async function balance(
    context: AuthContext | null,
    accountId: string,
  ): Promise<AccountBalanceResponse> {
    const scope = await authorizeAccountRead(db, context, "balance");

    try {
      const snapshot = await findAccountBalance(db, {
        ...scope,
        account_id: parseAccountUuid(accountId, "Invalid account identifier."),
      });

      if (!snapshot) throw new AppError("not_found", "Account not found.");

      return {
        account: toAccountDto(snapshot.account),
        balance: toAccountBalanceDto(snapshot),
      };
    } catch (error) {
      throwAccountError(error);
    }
  }

  return { list, get, balance };
}
