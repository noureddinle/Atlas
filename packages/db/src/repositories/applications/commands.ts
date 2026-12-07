import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockMerchantById } from "../merchants/queries.js";
import type { Merchant } from "../merchants/types.js";
import { findPaymentProviderById } from "../payment-providers/queries.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingAuditContext, billingScope, billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { accountApplicationColumns } from "./columns.js";
import { AccountApplicationError } from "./errors.js";
import { lockAccountApplicationById } from "./queries.js";
import type {
  AccountApplication,
  CreateAccountApplicationInput,
  SubmitAccountApplicationInput,
  UpdateAccountApplicationInput,
} from "./types.js";
import { normalizeApplicationDetails, normalizeApplicationTarget } from "./validation.js";

function legalIdentity(merchant: Merchant) {
  const registration = merchant.type === "company" ? merchant.rc_number : merchant.ae_number;

  if (registration === null) {
    throw new AccountApplicationError("merchant_details_incomplete");
  }

  return {
    business_type: merchant.type,
    legal_name: merchant.legal_name,
    registration_number: registration,
    tax_identifier: merchant.ice,
  };
}

async function assertNoCurrentRelationship(
  trx: Transaction<Database>,
  merchantId: string,
): Promise<void> {
  const [open, current] = await Promise.all([
    trx
      .selectFrom("account_applications")
      .select("id")
      .where("merchant_id", "=", merchantId)
      .where("status", "in", ["draft", "submitted", "under_review"])
      .executeTakeFirst(),
    trx
      .selectFrom("main_account_openings")
      .select("id")
      .where("merchant_id", "=", merchantId)
      .where("currency", "=", "MAD")
      .where("status", "in", ["opening", "active"])
      .executeTakeFirst(),
  ]);

  if (open) throw new AccountApplicationError("application_open");
  if (current) throw new AccountApplicationError("main_account_opening_exists");
}

/** Drafts reuse the approved merchant's legal identity; no documents are stored. */
export async function createAccountApplication(
  trx: Transaction<Database>,
  input: CreateAccountApplicationInput,
): Promise<AccountApplication> {
  const scope = billingScope(input);
  const audit = billingAuditContext(input);
  assertPaymentProviderId(input.payment_provider_id);
  const details = normalizeApplicationDetails(input);

  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new AccountApplicationError("merchant_not_found");
  if (!merchantMayOperate(merchant)) throw new AccountApplicationError("merchant_not_eligible");

  await assertNoCurrentRelationship(trx, scope.merchant_id);

  const application = await trx
    .insertInto("account_applications")
    .values({
      merchant_id: scope.merchant_id,
      payment_provider_id: input.payment_provider_id,
      currency: "MAD",
      ...legalIdentity(merchant),
      activity: details.activity ?? input.activity,
      address_line: details.address_line ?? input.address_line,
      city: details.city ?? input.city,
      expected_monthly_volume_minor:
        details.expected_monthly_volume_minor ?? input.expected_monthly_volume_minor,
      created_by: billingUuid(input.created_by),
    })
    .returning(accountApplicationColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: application.merchant_id,
    actor: audit.actor,
    action: "account_application.created",
    target: { kind: "account_application", id: application.id },
    metadata: audit.metadata,
  });

  return application;
}

export async function updateAccountApplication(
  trx: Transaction<Database>,
  input: UpdateAccountApplicationInput,
): Promise<AccountApplication> {
  const target = normalizeApplicationTarget(input);
  const audit = billingAuditContext(input);
  const changes = normalizeApplicationDetails(input);

  if (Object.keys(changes).length === 0) {
    throw new RangeError("Provide at least one application field");
  }

  const current = await lockAccountApplicationById(trx, target);
  if (!current) throw new AccountApplicationError("application_not_found");
  if (current.status !== "draft") throw new AccountApplicationError("not_draft");

  const application = await trx
    .updateTable("account_applications")
    .set(changes)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.application_id)
    .where("status", "=", "draft")
    .returning(accountApplicationColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: application.merchant_id,
    actor: audit.actor,
    action: "account_application.updated",
    target: { kind: "account_application", id: application.id },
    metadata: audit.metadata,
  });

  return application;
}

/**
 * Submission requires a still-approved merchant with a verified identity at the
 * partner. The caller enqueues partner processing in the same transaction.
 */
export async function submitAccountApplication(
  trx: Transaction<Database>,
  input: SubmitAccountApplicationInput,
): Promise<AccountApplication> {
  const target = normalizeApplicationTarget(input);
  const audit = billingAuditContext(input);
  const submittedBy = billingUuid(input.submitted_by);

  const current = await lockAccountApplicationById(trx, target);
  if (!current) throw new AccountApplicationError("application_not_found");
  if (current.status !== "draft") throw new AccountApplicationError("not_draft");

  const merchant = await lockMerchantById(trx, target.merchant_id);
  if (!merchantMayOperate(merchant)) throw new AccountApplicationError("merchant_not_eligible");

  const provider = await findPaymentProviderById(trx, current.payment_provider_id);
  if (!provider?.active) throw new AccountApplicationError("provider_not_eligible");

  const identity = await findLatestMerchantVerification(trx, {
    merchant_id: target.merchant_id,
    payment_provider_id: current.payment_provider_id,
  });
  if (identity?.status !== "verified" || identity.level === null) {
    throw new AccountApplicationError("verification_required");
  }

  const application = await trx
    .updateTable("account_applications")
    .set({ status: "submitted", submitted_by: submittedBy })
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.application_id)
    .where("status", "=", "draft")
    .returning(accountApplicationColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: application.merchant_id,
    actor: audit.actor,
    action: "account_application.submitted",
    target: { kind: "account_application", id: application.id },
    metadata: audit.metadata,
  });

  return application;
}
