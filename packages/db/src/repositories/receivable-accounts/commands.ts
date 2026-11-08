import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor, normalizeLedgerUuid } from "../ledger/validation.js";
import { ledgerAccountColumns } from "../ledger-accounts/columns.js";
import { PartnerReceivableError } from "./errors.js";
import { findPartnerReceivableAccount } from "./queries.js";
import type { PartnerReceivableProvisionResult, ProvisionPartnerReceivableInput } from "./types.js";
import { normalizePartnerReceivableScope, partnerReceivableCode } from "./validation.js";

// Trusted setup command. Creates an empty ledger account, never money. Call in
// withTransaction and propagate errors. It does not contact a licensed partner.
export async function provisionPartnerReceivableAccount(
  trx: Transaction<Database>,
  input: ProvisionPartnerReceivableInput,
): Promise<PartnerReceivableProvisionResult> {
  const scope = normalizePartnerReceivableScope(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const partner = await trx
    .selectFrom("acquirers")
    .select(["id", "active"])
    .where("id", "=", scope.acquirer_id)
    .forShare()
    .executeTakeFirst();
  if (!partner) throw new PartnerReceivableError("partner_not_found");
  const existing = await findPartnerReceivableAccount(trx, scope);
  if (!existing && !partner.active) throw new PartnerReceivableError("partner_inactive");
  const inserted = existing
    ? undefined
    : await trx
        .insertInto("ledger_accounts")
        .values({
          ...scope,
          code: partnerReceivableCode(scope),
          type: "acquirer_receivable",
          normal_balance: "debit",
          wallet_id: null,
          allow_negative: false,
        })
        .onConflict((conflict) =>
          conflict.columns(["acquirer_id", "mode", "currency", "type"]).doNothing(),
        )
        .returning(ledgerAccountColumns)
        .executeTakeFirst();
  const account = await trx
    .selectFrom("ledger_accounts")
    .select(ledgerAccountColumns)
    .where("acquirer_id", "=", scope.acquirer_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .where("type", "=", "acquirer_receivable")
    .forUpdate()
    .executeTakeFirst();
  if (
    !account ||
    account.code !== partnerReceivableCode(scope) ||
    account.wallet_id !== null ||
    account.normal_balance !== "debit" ||
    account.allow_negative
  )
    throw new PartnerReceivableError("account_configuration");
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
    if (history) throw new PartnerReceivableError("balance_cache_missing");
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
