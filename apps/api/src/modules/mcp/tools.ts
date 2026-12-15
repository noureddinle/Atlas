import {
  type Account,
  type McpAccount,
  McpAccountSchema,
  type McpGetAccountBalanceInput,
  type McpGetAccountBalanceOutput,
  type McpListAccountsInput,
  type McpListAccountsOutput,
} from "@atlas/contract";
import type { AccountsService } from "../accounts/index.js";
import type { AuthContext } from "../auth/identity/index.js";

export type McpAccounts = Pick<AccountsService, "list" | "balance">;

/** Only these fields reach the AI client. */
function toMcpAccount(account: Account): McpAccount {
  return McpAccountSchema.parse({
    id: account.id,
    kind: account.kind,
    name: account.name,
    status: account.status,
    currency: account.currency,
  });
}

/** What each tool does. The accounts service checks the user's access on every call. */
export function createMcpTools(accounts: McpAccounts) {
  async function listAccounts(
    context: AuthContext | null,
    { limit, ...filters }: McpListAccountsInput,
  ): Promise<McpListAccountsOutput> {
    const page = await accounts.list(context, { ...filters, limit: String(limit) });

    return { items: page.items.map(toMcpAccount), nextCursor: page.nextCursor };
  }

  async function getAccountBalance(
    context: AuthContext | null,
    { accountId }: McpGetAccountBalanceInput,
  ): Promise<McpGetAccountBalanceOutput> {
    const { account, balance } = await accounts.balance(context, accountId);

    return { account: toMcpAccount(account), balance };
  }

  return { listAccounts, getAccountBalance };
}

export type McpTools = ReturnType<typeof createMcpTools>;
