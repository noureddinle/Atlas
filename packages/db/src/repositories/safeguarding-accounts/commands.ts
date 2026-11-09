import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor, normalizeLedgerUuid } from "../ledger/validation.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import { PaymentProviderSafeguardError } from "./errors.js";
import { findPaymentProviderSafeguardAccount } from "./queries.js";
import type {
  PaymentProviderSafeguardProvisionResult,
  ProvisionPaymentProviderSafeguardInput,
} from "./types.js";
import {
  normalizePaymentProviderSafeguardScope,
  paymentProviderSafeguardCode,
} from "./validation.js";

// Trusted setup command. Creates an empty ledger account, never money. Call in
// withTransaction and propagate errors. It does not contact a licensed payment provider.
export async function provisionPaymentProviderSafeguardAccount(
  trx: Transaction<Database>,
  input: ProvisionPaymentProviderSafeguardInput,
): Promise<PaymentProviderSafeguardProvisionResult> {
  const scope = normalizePaymentProviderSafeguardScope(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const paymentProvider = await trx
    .selectFrom("payment_providers")
    .select(["id", "active"])
    .where("id", "=", scope.payment_provider_id)
    .forShare()
    .executeTakeFirst();
  if (!paymentProvider) throw new PaymentProviderSafeguardError("payment_provider_not_found");
  const existing = await findPaymentProviderSafeguardAccount(trx, scope);
  if (!existing && !paymentProvider.active)
    throw new PaymentProviderSafeguardError("payment_provider_inactive");
  const inserted = existing
    ? undefined
    : await trx
        .insertInto("ledger_accounts")
        .values({
          ...scope,
          code: paymentProviderSafeguardCode(scope),
          type: "safeguarding_asset",
          normal_balance: "debit",
          wallet_id: null,
          allow_negative: false,
        })
        .onConflict((conflict) =>
          conflict.columns(["payment_provider_id", "mode", "currency", "type"]).doNothing(),
        )
        .returning(ledgerAccountColumns)
        .executeTakeFirst();
  const account = await trx
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "safeguarding_asset")
    .forUpdate()
    .executeTakeFirst();
  if (
    !account ||
    account.code !== paymentProviderSafeguardCode(scope) ||
    account.wallet_id !== null ||
    account.normal_balance !== "debit" ||
    account.allow_negative
  )
    throw new PaymentProviderSafeguardError("account_configuration");
  const balance = await trx
    .selectFrom("account_balances")
    .select("account_id")
    .where("account_id", "=", account.id)
    .executeTakeFirst();
  if (!balance) {
    const history = await trx
      .selectFrom("ledger_entries")
      .select("id")
      .where("account_id", "=", account.id)
      .limit(1)
      .executeTakeFirst();
    if (history) throw new PaymentProviderSafeguardError("balance_cache_missing");
    await trx.insertInto("account_balances").values({ account_id: account.id }).execute();
  }
  if (inserted)
    await appendAuditLog(trx, {
      merchant_id: null,
      actor,
      action: "ledger_account.provisioned",
      target: { kind: "ledger_account", id: account.id },
      metadata: { mode: scope.mode, ...(requestId === undefined ? {} : { request_id: requestId }) },
    });
  return { account, created: inserted !== undefined };
}
