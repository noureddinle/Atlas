import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import type { AuditAction, AuditActor } from "../audit-logs/types.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertValidDate, merchantMayOperate } from "../shared/validation.js";
import { resolveTaxConfiguration } from "../tax-rates/configuration.js";
import { paymentLinkColumns } from "./columns.js";
import { PaymentLinkError } from "./errors.js";
import type {
  ChangePaymentLinkExpiryInput,
  ChangePaymentLinkStatusInput,
  CreatePaymentLinkInput,
  PaymentLink,
  PaymentLinkScope,
  PaymentLinkTarget,
  RenamePaymentLinkInput,
  UpdatePaymentLinkTaxSettingsInput,
} from "./types.js";
import {
  assertCreatePaymentLinkInput,
  assertPaymentLinkTitle,
  MAX_PAYMENT_LINK_LIFETIME_DAYS,
} from "./validation.js";

function audited(input: PaymentLinkScope & { actor: AuditActor; request_id?: string }) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    actor: normalizeLedgerActor(input.actor),
    metadata: { mode: input.mode, ...(requestId === undefined ? {} : { request_id: requestId }) },
  };
}

function target(input: PaymentLinkTarget) {
  return {
    ...normalizeLedgerScope(input),
    payment_link_id: normalizeLedgerUuid(input.payment_link_id),
  };
}

async function audit(
  trx: Transaction<Database>,
  link: PaymentLink,
  action: AuditAction,
  info: ReturnType<typeof audited>,
) {
  await appendAuditLog(trx, {
    merchant_id: link.merchant_id,
    actor: info.actor,
    action,
    target: { kind: "payment_link", id: link.id },
    metadata: info.metadata,
  });
}

// Amount, currency and slug are immutable once created: payments reference the
// link by (id, merchant, mode, currency) and customers may already hold the URL.
// Payment creation re-checks that the link is active, unexpired and the amount matches.
export async function createPaymentLink(
  trx: Transaction<Database>,
  input: CreatePaymentLinkInput,
): Promise<PaymentLink> {
  const scope = normalizeLedgerScope(input);
  assertCreatePaymentLinkInput(input);
  const info = audited(input);
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new PaymentLinkError("merchant_not_found");
  if (!merchantMayOperate(merchant, scope.mode))
    throw new PaymentLinkError("merchant_not_eligible");

  const expiresAt = input.expires_at ?? null;
  const taxes = await resolveTaxConfiguration(trx, scope, input);
  if (expiresAt !== null) {
    const { valid } = await sql<{ valid: boolean }>`
      SELECT ${expiresAt}::timestamptz > statement_timestamp()
         AND ${expiresAt}::timestamptz <= statement_timestamp() + ${MAX_PAYMENT_LINK_LIFETIME_DAYS} * interval '1 day'
         AS valid
    `
      .execute(trx)
      .then((result) => result.rows[0] ?? { valid: false });
    if (!valid) throw new PaymentLinkError("expiry_in_past");
  }

  const link = await trx
    .insertInto("payment_links")
    .values({
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      slug: input.slug,
      title: input.title.trim(),
      amount_minor: input.amount_minor,
      ...taxes,
      currency: input.currency,
      active: true,
      expires_at: expiresAt,
      created_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) => conflict.column("slug").doNothing())
    .returning(paymentLinkColumns)
    .executeTakeFirst();
  if (!link) throw new PaymentLinkError("slug_taken");
  await audit(trx, link, "payment_link.created", info);
  return link;
}

export async function renamePaymentLink(
  trx: Transaction<Database>,
  input: RenamePaymentLinkInput,
): Promise<PaymentLink> {
  const where = target(input);
  assertPaymentLinkTitle(input.title);
  const info = audited(input);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new PaymentLinkError("merchant_not_found");
  const link = await trx
    .updateTable("payment_links")
    .set({ title: input.title.trim() })
    .where("id", "=", where.payment_link_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .returning(paymentLinkColumns)
    .executeTakeFirst();
  if (!link) throw new PaymentLinkError("link_not_found");
  await audit(trx, link, "payment_link.renamed", info);
  return link;
}

async function existingLink(trx: Transaction<Database>, where: ReturnType<typeof target>) {
  const link = await trx
    .selectFrom("payment_links")
    .select(paymentLinkColumns)
    .where("id", "=", where.payment_link_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .forUpdate()
    .executeTakeFirst();
  if (!link) throw new PaymentLinkError("link_not_found");
  return link;
}

/** Applies only to future quotes; existing checkout snapshots retain their original tax. */
export async function updatePaymentLinkTaxSettings(
  trx: Transaction<Database>,
  input: UpdatePaymentLinkTaxSettingsInput,
): Promise<PaymentLink> {
  const where = target(input);
  const info = audited(input);
  const merchant = await lockMerchantById(trx, where.merchant_id);
  if (!merchant) throw new PaymentLinkError("merchant_not_found");
  if (!merchantMayOperate(merchant, where.mode))
    throw new PaymentLinkError("merchant_not_eligible");
  const current = await existingLink(trx, where);
  const taxes = await resolveTaxConfiguration(trx, where, input, current);
  if (
    taxes.tax_calculation === current.tax_calculation &&
    taxes.default_tax_rate_id === current.default_tax_rate_id
  )
    return current;
  const link = await trx
    .updateTable("payment_links")
    .set(taxes)
    .where("id", "=", current.id)
    .returning(paymentLinkColumns)
    .executeTakeFirstOrThrow();
  await audit(trx, link, "payment_link.tax_settings_updated", info);
  return link;
}

// Stops new payments immediately (payment creation locks the link FOR SHARE).
// Payments already created from the link are unaffected. Idempotent.
export async function deactivatePaymentLink(
  trx: Transaction<Database>,
  input: ChangePaymentLinkStatusInput,
): Promise<PaymentLink> {
  const where = target(input);
  const info = audited(input);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new PaymentLinkError("merchant_not_found");
  const current = await existingLink(trx, where);
  if (!current.active) return current;
  const link = await trx
    .updateTable("payment_links")
    .set({ active: false })
    .where("id", "=", current.id)
    .returning(paymentLinkColumns)
    .executeTakeFirstOrThrow();
  await audit(trx, link, "payment_link.deactivated", info);
  return link;
}

export async function reactivatePaymentLink(
  trx: Transaction<Database>,
  input: ChangePaymentLinkStatusInput,
): Promise<PaymentLink> {
  const where = target(input);
  const info = audited(input);
  const merchant = await lockMerchantById(trx, where.merchant_id);
  if (!merchant) throw new PaymentLinkError("merchant_not_found");
  if (!merchantMayOperate(merchant, where.mode))
    throw new PaymentLinkError("merchant_not_eligible");
  const current = await existingLink(trx, where);
  if (current.active) return current;
  const link = await trx
    .updateTable("payment_links")
    .set({ active: true })
    .where("id", "=", current.id)
    .where((eb) =>
      eb.or([
        eb("expires_at", "is", null),
        eb("expires_at", ">", sql<Date>`statement_timestamp()`),
      ]),
    )
    .returning(paymentLinkColumns)
    .executeTakeFirst();
  if (!link) throw new PaymentLinkError("link_expired");
  await audit(trx, link, "payment_link.reactivated", info);
  return link;
}

export async function changePaymentLinkExpiry(
  trx: Transaction<Database>,
  input: ChangePaymentLinkExpiryInput,
): Promise<PaymentLink> {
  const where = target(input);
  const info = audited(input);
  const expiresAt = input.expires_at;

  if (expiresAt !== null) {
    assertValidDate(expiresAt, "Payment link expiry");
  }

  const merchant = await lockMerchantById(trx, where.merchant_id);

  if (!merchant) {
    throw new PaymentLinkError("merchant_not_found");
  }

  if (!merchantMayOperate(merchant, where.mode)) {
    throw new PaymentLinkError("merchant_not_eligible");
  }

  const current = await existingLink(trx, where);

  if ((current.expires_at?.getTime() ?? null) === (expiresAt?.getTime() ?? null)) {
    return current;
  }

  if (expiresAt !== null) {
    const result = await sql<{ valid: boolean }>`
      SELECT ${expiresAt}::timestamptz > statement_timestamp()
         AND ${expiresAt}::timestamptz <= statement_timestamp()
             + ${MAX_PAYMENT_LINK_LIFETIME_DAYS} * interval '1 day'
         AS valid
    `.execute(trx);

    if (result.rows[0]?.valid !== true) {
      throw new PaymentLinkError("expiry_in_past");
    }
  }

  const link = await trx
    .updateTable("payment_links")
    .set({ expires_at: expiresAt })
    .where("id", "=", where.payment_link_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .returning(paymentLinkColumns)
    .executeTakeFirstOrThrow();

  await audit(trx, link, "payment_link.expiry_changed", info);
  return link;
}
