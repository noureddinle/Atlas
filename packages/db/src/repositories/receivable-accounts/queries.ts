import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";
import { PaymentProviderReceivableError } from "./errors.js";
import type { PaymentProviderReceivableBalance, PaymentProviderReceivableScope } from "./types.js";
import { normalizePaymentProviderReceivableScope } from "./validation.js";

export function findPaymentProviderReceivableAccount(
  db: Kysely<Database>,
  input: PaymentProviderReceivableScope,
): Promise<LedgerAccount | undefined> {
  const scope = normalizePaymentProviderReceivableScope(input);
  return db
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "payment_provider_receivable")
    .executeTakeFirst();
}

export async function findPaymentProviderReceivableBalance(
  db: Kysely<Database>,
  input: PaymentProviderReceivableScope,
): Promise<PaymentProviderReceivableBalance | undefined> {
  const account = await findPaymentProviderReceivableAccount(db, input);
  if (!account) return undefined;
  const balance = await db
    .selectFrom("account_balances")
    .select("balance_minor")
    .where("account_id", "=", account.id)
    .executeTakeFirst();
  if (!balance) throw new PaymentProviderReceivableError("balance_cache_missing");
  return { account, balance_minor: balance.balance_minor };
}
