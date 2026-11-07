import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { PartnerSafeguardError } from "./errors.js";
import type { PartnerSafeguardBalance, PartnerSafeguardScope } from "./types.js";
import { normalizePartnerSafeguardScope } from "./validation.js";

// Internal platform/worker reads, never an unscoped merchant assistant tool.
// Include inactive partners: deactivation does not erase financial history.
export function findPartnerSafeguardAccount(
  db: Kysely<Database>,
  input: PartnerSafeguardScope,
): Promise<LedgerAccount | undefined> {
  const scope = normalizePartnerSafeguardScope(input);
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("acquirer_id", "=", scope.acquirer_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "partner_safeguard")
    .executeTakeFirst();
}

export async function findPartnerSafeguardBalance(
  db: Kysely<Database>,
  input: PartnerSafeguardScope,
): Promise<PartnerSafeguardBalance | undefined> {
  const account = await findPartnerSafeguardAccount(db, input);
  if (!account) return undefined;
  const balance = await db
    .selectFrom("account_balances")
    .select("balance_minor")
    .where("account_id", "=", account.id)
    .executeTakeFirst();
  if (!balance) throw new PartnerSafeguardError("balance_cache_missing");
  return { account, balance_minor: balance.balance_minor };
}
