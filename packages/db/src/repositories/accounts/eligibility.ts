import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedBankAccountColumns } from "./columns.js";
import { lockBankAccountById } from "./queries.js";
import type { BankPayoutScope, BankPayoutTarget, EligibleBankAccount } from "./types.js";

function eligibleAccounts(db: Kysely<Database>, scope: BankPayoutScope) {
  return db
    .selectFrom("bank_accounts")
    .innerJoin("merchants", "merchants.id", "bank_accounts.merchant_id")
    .innerJoin("payment_providers", (join) =>
      join.on("payment_providers.id", "=", scope.payment_provider_id),
    )
    .innerJoinLateral(
      (eb) =>
        eb
          .selectFrom("bank_account_verifications as verification")
          .select(["verification.id as bank_verification_id", "verification.status"])
          .whereRef("verification.bank_account_id", "=", "bank_accounts.id")
          .whereRef("verification.merchant_id", "=", "bank_accounts.merchant_id")
          .where("verification.payment_provider_id", "=", scope.payment_provider_id)
          .where("verification.mode", "=", scope.mode)
          .orderBy("verification.created_at", "desc")
          .orderBy("verification.id", "desc")
          .limit(1)
          .as("latest_verification"),
      (join) => join.onTrue(),
    )
    .select(qualifiedBankAccountColumns)
    .select("latest_verification.bank_verification_id")
    .where("bank_accounts.merchant_id", "=", scope.merchant_id)
    .where("bank_accounts.disabled_at", "is", null)
    .where("payment_providers.active", "=", true)
    .where("latest_verification.status", "=", "verified")
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      scope.mode === "test" ? eb.val(true) : eb("merchants.status", "=", "approved"),
    );
}

// Payment provider/mode come from stored wallet/payment provider context. These records identify
// a destination, not authority to move funds or bypass wallet/payment checks.
export function findEligibleBankAccountForPayout(
  db: Kysely<Database>,
  input: BankPayoutTarget,
): Promise<EligibleBankAccount | undefined> {
  return eligibleAccounts(db, input)
    .where("bank_accounts.id", "=", input.bank_account_id)
    .executeTakeFirst();
}

export function findEligibleDefaultBankAccountForPayout(
  db: Kysely<Database>,
  scope: BankPayoutScope,
): Promise<EligibleBankAccount | undefined> {
  return eligibleAccounts(db, scope)
    .where("bank_accounts.is_default", "=", true)
    .executeTakeFirst();
}

export async function lockEligibleBankAccountForPayout(
  trx: Transaction<Database>,
  input: BankPayoutTarget,
): Promise<EligibleBankAccount | undefined> {
  if (!(await lockBankAccountById(trx, input))) return undefined;
  return eligibleAccounts(trx, input)
    .where("bank_accounts.id", "=", input.bank_account_id)
    .forUpdate("bank_accounts")
    .executeTakeFirst();
}
