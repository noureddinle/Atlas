import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { ensureWalletLedgerAccounts } from "../ledger-accounts/provisioning.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingAuditContext, billingScope, billingUuid } from "../shared/billing.js";
import { assertPrintableKey, merchantMayOperate } from "../shared/validation.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { walletColumns } from "../wallets/columns.js";
import type { Wallet } from "../wallets/types.js";
import { businessAccountColumns } from "./columns.js";
import { BusinessAccountError, BusinessAccountOutcomeConflictError } from "./errors.js";
import { findAccountLimitProfile } from "./limits.js";
import { lockBusinessAccountById } from "./queries.js";
import type {
  BusinessAccount,
  BusinessAccountCommandResult,
  BusinessAccountOpeningClaim,
  BusinessAccountOpeningInput,
  ConfirmBusinessAccountActivatedInput,
  CreateBusinessAccountOpeningInput,
  PaymentProviderBusinessAccountResultInput,
  RecordBusinessAccountSubmissionInput,
} from "./types.js";

function businessAccountProviderIdempotencyKey(id: string): string {
  return `software:business-account:${id}:opening`;
}

/** Starts an opening for a partner-approved application; it is not an active account. */
export async function createBusinessAccountOpening(
  trx: Transaction<Database>,
  input: CreateBusinessAccountOpeningInput,
): Promise<BusinessAccount> {
  const scope = billingScope(input);
  const audit = billingAuditContext(input);

  const application = await trx
    .selectFrom("account_applications")
    .select(["id", "merchant_id", "payment_provider_id", "currency", "status"])
    .where("merchant_id", "=", scope.merchant_id)
    .where("id", "=", billingUuid(input.application_id))
    .executeTakeFirst();

  if (application?.status !== "approved") {
    throw new BusinessAccountError("not_openable");
  }

  const profile = await findAccountLimitProfile(trx, application);
  if (!profile) throw new BusinessAccountError("limits_invalid");

  const businessAccount = await trx
    .insertInto("business_accounts")
    .values({
      merchant_id: application.merchant_id,
      application_id: application.id,
      payment_provider_id: application.payment_provider_id,
      limit_profile_id: profile.id,
      currency: application.currency,
    })
    .returning(businessAccountColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: businessAccount.merchant_id,
    actor: audit.actor,
    action: "business_account.created",
    target: { kind: "business_account", id: businessAccount.id },
    metadata: audit.metadata,
  });

  return businessAccount;
}

function prepareOpening(input: BusinessAccountOpeningInput) {
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);
  return {
    ...billingScope(input),
    business_account_id: billingUuid(input.business_account_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

function auditMetadata(command: { request_id?: string }) {
  return command.request_id === undefined ? {} : { request_id: command.request_id };
}

// Commit the claim before partner I/O; recovery reuses the same idempotency key.
export async function claimBusinessAccountOpening(
  trx: Transaction<Database>,
  input: BusinessAccountOpeningInput,
): Promise<BusinessAccountOpeningClaim> {
  const command = prepareOpening(input);
  const providerKey = businessAccountProviderIdempotencyKey(command.business_account_id);
  const current = await lockBusinessAccountById(trx, command);

  if (!current) throw new BusinessAccountError("business_account_not_found");
  if (current.status !== "opening") throw new BusinessAccountError("not_openable");

  const application = await trx
    .selectFrom("account_applications")
    .select("provider_application_reference")
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", current.application_id)
    .executeTakeFirstOrThrow();

  if (application.provider_application_reference === null) {
    throw new BusinessAccountError("not_openable");
  }

  const claim = {
    provider_application_reference: application.provider_application_reference,
    provider_idempotency_key: providerKey,
  };

  if (current.opening_started_at !== null) {
    return { ...claim, business_account: current, claimed: false };
  }

  if (!merchantMayOperate(await lockMerchantById(trx, command.merchant_id))) {
    throw new BusinessAccountError("merchant_not_eligible");
  }

  const businessAccount = await trx
    .updateTable("business_accounts")
    .set({ opening_started_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", current.id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is", null)
    .returning(businessAccountColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "business_account.opening",
    target: { kind: "business_account", id: businessAccount.id },
    metadata: auditMetadata(command),
  });

  return { ...claim, business_account: businessAccount, claimed: true };
}

function prepareResult(input: PaymentProviderBusinessAccountResultInput) {
  assertPaymentProviderId(input.payment_provider_id);
  if (input.provider_account_reference !== null) {
    assertPrintableKey(input.provider_account_reference, "Business account provider reference");
  }
  return {
    ...prepareOpening(input),
    payment_provider_id: input.payment_provider_id,
    provider_account_reference: input.provider_account_reference,
  };
}

function assertResult(current: BusinessAccount, input: ReturnType<typeof prepareResult>): void {
  if (
    current.payment_provider_id !== input.payment_provider_id ||
    (current.provider_account_reference !== null &&
      current.provider_account_reference !== input.provider_account_reference)
  ) {
    throw new BusinessAccountOutcomeConflictError();
  }
}

/** Persists an accepted, pending partner reference. No account becomes active. */
export async function recordBusinessAccountSubmission(
  trx: Transaction<Database>,
  input: RecordBusinessAccountSubmissionInput,
): Promise<BusinessAccountCommandResult> {
  const command = prepareResult(input);
  const current = await lockBusinessAccountById(trx, command);

  if (!current) throw new BusinessAccountError("business_account_not_found");
  assertResult(current, command);

  if (current.provider_account_reference === command.provider_account_reference) {
    return { business_account: current, replayed: true };
  }
  if (current.status !== "opening" || current.opening_started_at === null) {
    throw new BusinessAccountError("not_openable");
  }

  const businessAccount = await trx
    .updateTable("business_accounts")
    .set({ provider_account_reference: command.provider_account_reference })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", current.id)
    .where("status", "=", "opening")
    .where("provider_account_reference", "is", null)
    .returning(businessAccountColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "business_account.submitted",
    target: { kind: "business_account", id: businessAccount.id },
    metadata: auditMetadata(command),
  });

  return { business_account: businessAccount, replayed: false };
}

/**
 * Binds the Main account's wallet. An existing wallet for this merchant and
 * currency (with its balances and history) is reused when it routes through
 * the same partner and has no other business account.
 */
async function bindMainWallet(
  trx: Transaction<Database>,
  current: BusinessAccount,
): Promise<Wallet> {
  const profile = await findAccountLimitProfile(trx, current);
  if (
    !profile ||
    profile.id !== current.limit_profile_id ||
    profile.max_balance_minor <= 0n ||
    profile.max_monthly_in_minor <= 0n ||
    profile.max_single_txn_minor <= 0n
  ) {
    throw new BusinessAccountError("limits_invalid");
  }

  const existing = await trx
    .selectFrom("wallets")
    .select(walletColumns)
    .where("merchant_id", "=", current.merchant_id)
    .where("currency", "=", current.currency)
    .forUpdate()
    .executeTakeFirst();

  if (existing) {
    const bound = await trx
      .selectFrom("business_accounts")
      .select("id")
      .where("wallet_id", "=", existing.id)
      .executeTakeFirst();

    if (
      bound ||
      existing.status !== "active" ||
      existing.payment_provider_id !== current.payment_provider_id
    ) {
      throw new BusinessAccountError("wallet_conflict");
    }

    await ensureWalletLedgerAccounts(trx, existing);
    return existing;
  }

  const identity = await findLatestMerchantVerification(trx, {
    merchant_id: current.merchant_id,
    payment_provider_id: current.payment_provider_id,
  });
  if (identity?.status !== "verified" || identity.level === null) {
    throw new BusinessAccountError("verification_required");
  }

  const wallet = await trx
    .insertInto("wallets")
    .values({
      merchant_id: current.merchant_id,
      currency: current.currency,
      payment_provider_id: current.payment_provider_id,
      tier: identity.level,
      status: "active",
      frozen_reason: null,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(walletColumns)
    .executeTakeFirstOrThrow();

  await ensureWalletLedgerAccounts(trx, wallet);
  return wallet;
}

/** Activation requires a provider-confirmed opening of the claimed request. */
export async function confirmBusinessAccountActivated(
  trx: Transaction<Database>,
  input: ConfirmBusinessAccountActivatedInput,
): Promise<BusinessAccountCommandResult> {
  const command = prepareResult(input);
  const reference = command.provider_account_reference;
  if (reference === null) throw new RangeError("Activation requires a provider reference");
  if (typeof input.rib_last4 !== "string" || !/^[0-9]{4}$/.test(input.rib_last4)) {
    throw new RangeError("Main account identifier suffix must contain four digits");
  }

  const current = await lockBusinessAccountById(trx, command);
  if (!current) throw new BusinessAccountError("business_account_not_found");
  assertResult(current, command);

  if (current.status === "active") {
    if (current.rib_last4 !== input.rib_last4) throw new BusinessAccountOutcomeConflictError();
    return { business_account: current, replayed: true };
  }
  if (current.status === "failed") throw new BusinessAccountOutcomeConflictError();
  if (current.opening_started_at === null) throw new BusinessAccountError("not_openable");

  const wallet = await bindMainWallet(trx, current);

  const businessAccount = await trx
    .updateTable("business_accounts")
    .set({
      status: "active",
      wallet_id: wallet.id,
      provider_account_reference: reference,
      rib_last4: input.rib_last4,
    })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", current.id)
    .where("status", "=", "opening")
    .returning(businessAccountColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "business_account.activated",
    target: { kind: "business_account", id: businessAccount.id },
    metadata: auditMetadata(command),
  });

  return { business_account: businessAccount, replayed: false };
}

async function failOpening(
  trx: Transaction<Database>,
  current: BusinessAccount,
  command: ReturnType<typeof prepareOpening>,
  reference: string | null,
): Promise<BusinessAccountCommandResult> {
  const businessAccount = await trx
    .updateTable("business_accounts")
    .set({
      status: "failed",
      ...(reference === null ? {} : { provider_account_reference: reference }),
    })
    .where("merchant_id", "=", command.merchant_id)
    .where("id", "=", current.id)
    .where("status", "=", "opening")
    .returning(businessAccountColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "business_account.failed",
    target: { kind: "business_account", id: businessAccount.id },
    metadata: auditMetadata(command),
  });

  return { business_account: businessAccount, replayed: false };
}

/** Definitive partner refusal only; an uncertain result keeps the opening pending. */
export async function confirmBusinessAccountFailed(
  trx: Transaction<Database>,
  input: PaymentProviderBusinessAccountResultInput,
): Promise<BusinessAccountCommandResult> {
  const command = prepareResult(input);
  const current = await lockBusinessAccountById(trx, command);

  if (!current) throw new BusinessAccountError("business_account_not_found");
  assertResult(current, command);

  if (current.status === "failed") return { business_account: current, replayed: true };
  if (current.status === "active") throw new BusinessAccountOutcomeConflictError();
  if (current.opening_started_at === null) throw new BusinessAccountError("not_openable");

  return failOpening(trx, current, command, command.provider_account_reference);
}

/** Local refusal before any partner request was sent (for example a suspended merchant). */
export async function rejectBusinessAccountOpeningBeforeDispatch(
  trx: Transaction<Database>,
  input: BusinessAccountOpeningInput,
): Promise<BusinessAccountCommandResult> {
  const command = prepareOpening(input);
  const current = await lockBusinessAccountById(trx, command);

  if (!current) throw new BusinessAccountError("business_account_not_found");
  if (current.status === "failed" && current.opening_started_at === null) {
    return { business_account: current, replayed: true };
  }
  if (current.status !== "opening" || current.opening_started_at !== null) {
    throw new BusinessAccountError("not_openable");
  }

  return failOpening(trx, current, command, null);
}
