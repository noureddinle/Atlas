import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { PartnerReceivableError } from "./errors.js";
import type { PartnerReceivableBalance, PartnerReceivableScope } from "./types.js";
import { normalizePartnerReceivableScope } from "./validation.js";

export function findPartnerReceivableAccount(
  db: Kysely<Database>,
  input: PartnerReceivableScope,
): Promise<LedgerAccount | undefined> {
  const scope = normalizePartnerReceivableScope(input);
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("acquirer_id", "=", scope.acquirer_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "acquirer_receivable")
    .executeTakeFirst();
}

export async function findPartnerReceivableBalance(
  db: Kysely<Database>,
  input: PartnerReceivableScope,
): Promise<PartnerReceivableBalance | undefined> {
  const account = await findPartnerReceivableAccount(db, input);
  if (!account) return undefined;
  const balance = await db
    .selectFrom("account_balances")
    .select("balance_minor")
    .where("account_id", "=", account.id)
    .executeTakeFirst();
  if (!balance) throw new PartnerReceivableError("balance_cache_missing");
  return { account, balance_minor: balance.balance_minor };
}
