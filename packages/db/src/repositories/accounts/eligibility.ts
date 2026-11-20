import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedAccountColumns } from "./columns.js";
import { lockAccountById } from "./queries.js";
import type { BankPayoutScope, BankPayoutTarget, EligibleAccount } from "./types.js";

function eligibleAccounts(db: Kysely<Database>, scope: BankPayoutScope) {
  return db
    .selectFrom("accounts")
    .innerJoin("merchants", "merchants.id", "accounts.merchant_id")
    .innerJoin("payment_providers", (join) =>
      join.on("payment_providers.id", "=", scope.payment_provider_id),
    )
    .innerJoinLateral(
      (eb) =>
        eb
          .selectFrom("account_verifications as verification")
          .select(["verification.id as account_verification_id", "verification.status"])
          .whereRef("verification.account_id", "=", "accounts.id")
          .whereRef("verification.merchant_id", "=", "accounts.merchant_id")
          .where("verification.payment_provider_id", "=", scope.payment_provider_id)
          .where("verification.mode", "=", scope.mode)
          .orderBy("verification.created_at", "desc")
          .orderBy("verification.id", "desc")
          .limit(1)
          .as("latest_verification"),
      (join) => join.onTrue(),
    )
    .select(qualifiedAccountColumns)
    .select("latest_verification.account_verification_id")
    .where("accounts.merchant_id", "=", scope.merchant_id)
    .where("accounts.disabled_at", "is", null)
    .where("payment_providers.active", "=", true)
    .where("latest_verification.status", "=", "verified")
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      scope.mode === "test" ? eb.val(true) : eb("merchants.status", "=", "approved"),
    );
}

export function findEligibleAccountForPayout(
  db: Kysely<Database>,
  input: BankPayoutTarget,
): Promise<EligibleAccount | undefined> {
  return eligibleAccounts(db, input).where("accounts.id", "=", input.account_id).executeTakeFirst();
}

export function findEligibleDefaultAccountForPayout(
  db: Kysely<Database>,
  scope: BankPayoutScope,
): Promise<EligibleAccount | undefined> {
  return eligibleAccounts(db, scope).where("accounts.is_default", "=", true).executeTakeFirst();
}

export function findPreferredEligibleAccountForPayout(
  db: Kysely<Database>,
  scope: BankPayoutScope,
): Promise<EligibleAccount | undefined> {
  return eligibleAccounts(db, scope)
    .orderBy("accounts.is_default", "desc")
    .orderBy("accounts.created_at", "desc")
    .orderBy("accounts.id", "desc")
    .limit(1)
    .executeTakeFirst();
}

export async function lockEligibleAccountForPayout(
  trx: Transaction<Database>,
  input: BankPayoutTarget,
): Promise<EligibleAccount | undefined> {
  if (!(await lockAccountById(trx, input))) return undefined;
  return eligibleAccounts(trx, input)
    .where("accounts.id", "=", input.account_id)
    .forUpdate("accounts")
    .executeTakeFirst();
}
