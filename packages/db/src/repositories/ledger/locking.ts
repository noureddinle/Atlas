import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { LedgerPostingError } from "./errors.js";
import type { PreparedLedgerPosting } from "./fingerprint.js";
import { assertLedgerPaymentProviderContext } from "./provider-context.js";
import type { LedgerEntryInput } from "./types.js";
import { compareLedgerEntries, MAX_LEDGER_AMOUNT, MIN_LEDGER_BALANCE } from "./validation.js";

export async function lockLedgerPostingAccounts(
  trx: Transaction<Database>,
  posting: PreparedLedgerPosting,
): Promise<LedgerEntryInput[]> {
  const ids = [...new Set(posting.entries.map((entry) => entry.account_id))].sort();
  const preview = await trx
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("id", "in", ids)
    .execute();
  if (preview.length !== ids.length) throw new LedgerPostingError("account_not_found");

  const walletIds = [
    ...new Set(
      preview.flatMap((account) => (account.wallet_id === null ? [] : [account.wallet_id])),
    ),
  ].sort();
  const wallets =
    walletIds.length === 0
      ? []
      : await trx
          .selectFrom("wallets")
          .select(["id", "merchant_id", "mode", "currency", "payment_provider_id"])
          .where("id", "in", walletIds)
          .where("merchant_id", "=", posting.merchant_id)
          .where("mode", "=", posting.mode)
          .orderBy("id", "asc")
          .forUpdate()
          .execute();
  if (wallets.length !== walletIds.length) throw new LedgerPostingError("account_context_mismatch");
  const walletMap = new Map(wallets.map((wallet) => [wallet.id, wallet]));

  const accounts = await trx
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("id", "in", ids)
    .orderBy("id", "asc")
    .forUpdate()
    .execute();
  if (accounts.length !== ids.length) throw new LedgerPostingError("account_not_found");
  const accountMap = new Map(accounts.map((account) => [account.id, account]));

  for (const entry of posting.entries) {
    const account = accountMap.get(entry.account_id);
    if (!account || account.mode !== posting.mode || account.currency !== entry.currency) {
      throw new LedgerPostingError("account_context_mismatch");
    }
    if (account.wallet_id !== null) {
      const wallet = walletMap.get(account.wallet_id);
      if (
        !wallet ||
        wallet.currency !== account.currency ||
        account.allow_negative ||
        account.normal_balance !== "credit"
      ) {
        throw new LedgerPostingError("account_context_mismatch");
      }
    }
  }

  await assertLedgerPaymentProviderContext(trx, posting, accounts, wallets);

  const corrupt = await trx
    .selectFrom("ledger_accounts")
    .leftJoin("account_balances", "account_balances.account_id", "ledger_accounts.id")
    .select("ledger_accounts.id")
    .where("ledger_accounts.id", "in", ids)
    .where("account_balances.account_id", "is", null)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom("ledger_entries")
          .select("id")
          .whereRef("ledger_entries.account_id", "=", "ledger_accounts.id"),
      ),
    )
    .executeTakeFirst();
  if (corrupt) throw new LedgerPostingError("balance_cache_missing");

  await trx
    .insertInto("account_balances")
    .values(ids.map((id) => ({ account_id: id })))
    .onConflict((conflict) => conflict.column("account_id").doNothing())
    .execute();
  const balances = await trx
    .selectFrom("account_balances")
    .select(["account_id", "balance_minor"])
    .where("account_id", "in", ids)
    .orderBy("account_id", "asc")
    .forUpdate()
    .execute();

  for (const balance of balances) {
    const account = accountMap.get(balance.account_id) as LedgerAccount;
    if (!account.allow_negative && balance.balance_minor < 0n)
      throw new LedgerPostingError("balance_cache_invalid");
    let increases = 0n;
    let decreases = 0n;
    for (const entry of posting.entries) {
      if (entry.account_id !== account.id) continue;
      if (entry.direction === account.normal_balance) increases += entry.amount_minor;
      else decreases += entry.amount_minor;
    }
    const peak = balance.balance_minor + increases;
    const closing = peak - decreases;
    if (peak > MAX_LEDGER_AMOUNT || closing < MIN_LEDGER_BALANCE)
      throw new LedgerPostingError("balance_range_exceeded");
    if (!account.allow_negative && closing < 0n)
      throw new LedgerPostingError("insufficient_balance");
  }

  // All accounts are already locked in a stable ID order. Within each account,
  // apply increases first so a balanced batch cannot fail from a transient debit.
  return [...posting.entries].sort((a, b) => {
    if (a.account_id < b.account_id) return -1;
    if (a.account_id > b.account_id) return 1;
    const account = accountMap.get(a.account_id) as LedgerAccount;
    const aIncreases = a.direction === account.normal_balance;
    const bIncreases = b.direction === account.normal_balance;
    if (aIncreases !== bIncreases) return aIncreases ? -1 : 1;
    return compareLedgerEntries(a, b);
  });
}
