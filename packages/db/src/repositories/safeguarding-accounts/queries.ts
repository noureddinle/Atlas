import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { PaymentProviderSafeguardError } from "./errors.js";
import type { PaymentProviderSafeguardBalance, PaymentProviderSafeguardScope } from "./types.js";
import { normalizePaymentProviderSafeguardScope } from "./validation.js";

// Internal platform/worker reads, never an unscoped merchant assistant tool.
// Include inactive payment providers: deactivation does not erase financial history.
export function findPaymentProviderSafeguardAccount(
  db: Kysely<Database>,
  input: PaymentProviderSafeguardScope,
): Promise<LedgerAccount | undefined> {
  const scope = normalizePaymentProviderSafeguardScope(input);
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "safeguarding_asset")
    .executeTakeFirst();
}

export async function findPaymentProviderSafeguardBalance(
  db: Kysely<Database>,
  input: PaymentProviderSafeguardScope,
): Promise<PaymentProviderSafeguardBalance | undefined> {
  const account = await findPaymentProviderSafeguardAccount(db, input);
  if (!account) return undefined;
  const balance = await db
    .selectFrom("account_balances")
    .select("balance_minor")
    .where("account_id", "=", account.id)
    .executeTakeFirst();
  if (!balance) throw new PaymentProviderSafeguardError("balance_cache_missing");
  return { account, balance_minor: balance.balance_minor };
}
