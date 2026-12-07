import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { createMainAccountOpening } from "../main-account-openings/commands.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingUuid } from "../shared/billing.js";
import { assertPrintableKey } from "../shared/validation.js";
import { accountApplicationColumns } from "./columns.js";
import { AccountApplicationError, AccountApplicationOutcomeConflictError } from "./errors.js";
import { lockAccountApplicationById } from "./queries.js";
import type {
  AccountApplicationClaim,
  AccountApplicationProcessingInput,
  AccountApplicationResult,
  PaymentProviderApplicationResultInput,
} from "./types.js";
import { applicationProviderIdempotencyKey, normalizeApplicationTarget } from "./validation.js";

function prepareProcessing(input: AccountApplicationProcessingInput) {
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);
  return {
    ...normalizeApplicationTarget(input),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

/**
 * Commit the claim before partner I/O. A submitted application is claimed once;
 * later attempts and under-review polling reuse the same idempotency key.
 */
export async function claimAccountApplicationSubmission(
  trx: Transaction<Database>,
  input: AccountApplicationProcessingInput,
): Promise<AccountApplicationClaim> {
  const command = prepareProcessing(input);
  const providerKey = applicationProviderIdempotencyKey(command.application_id);
  const current = await lockAccountApplicationById(trx, command);

  if (!current) throw new AccountApplicationError("application_not_found");
  if (current.status !== "submitted" && current.status !== "under_review") {
    throw new AccountApplicationError("not_processable");
  }

  if (current.submission_started_at !== null) {
    return { application: current, claimed: false, provider_idempotency_key: providerKey };
  }

  const application = await trx
    .updateTable("account_applications")
    .set({ submission_started_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", command.application_id)
    .where("status", "=", "submitted")
    .where("submission_started_at", "is", null)
    .returning(accountApplicationColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "account_application.sent",
    target: { kind: "account_application", id: application.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { application, claimed: true, provider_idempotency_key: providerKey };
}

const order = { submitted: 0, under_review: 1, approved: 2, rejected: 2 } as const;

/**
 * Records a normalized partner decision. Approval creates the Main account
 * opening in the same transaction; it never activates an account by itself.
 */
export async function recordAccountApplicationResult(
  trx: Transaction<Database>,
  input: PaymentProviderApplicationResultInput,
): Promise<AccountApplicationResult> {
  const command = prepareProcessing(input);
  assertPaymentProviderId(input.payment_provider_id);
  assertPrintableKey(input.provider_application_reference, "Application provider reference");
  if (!["under_review", "approved", "rejected"].includes(input.status)) {
    throw new RangeError("Unknown partner application status");
  }

  const current = await lockAccountApplicationById(trx, command);
  if (!current) throw new AccountApplicationError("application_not_found");

  if (
    current.payment_provider_id !== input.payment_provider_id ||
    (current.provider_application_reference !== null &&
      current.provider_application_reference !== input.provider_application_reference)
  ) {
    throw new AccountApplicationOutcomeConflictError();
  }
  if (current.submission_started_at === null || current.status === "draft") {
    throw new AccountApplicationError("not_processable");
  }

  const currentRank = order[current.status];
  const nextRank = order[input.status];

  if (current.status === input.status || nextRank < currentRank) {
    // A repeated or older observation; decisions are final.
    if (currentRank === 2 && current.status !== input.status) {
      throw new AccountApplicationOutcomeConflictError();
    }
    return { application: current, main_account_opening: null, changed: false };
  }
  if (currentRank === 2) throw new AccountApplicationOutcomeConflictError();

  const application = await trx
    .updateTable("account_applications")
    .set({
      status: input.status,
      provider_application_reference: input.provider_application_reference,
    })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", command.application_id)
    .where("status", "=", current.status)
    .returning(accountApplicationColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: `account_application.${input.status}`,
    target: { kind: "account_application", id: application.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  const mainAccountOpening =
    application.status === "approved"
      ? await createMainAccountOpening(trx, {
          merchant_id: application.merchant_id,
          application_id: application.id,
          actor: command.actor,
          ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
        })
      : null;

  return { application, main_account_opening: mainAccountOpening, changed: true };
}
