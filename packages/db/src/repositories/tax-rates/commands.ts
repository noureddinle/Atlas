import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  type AuditAction,
  appendAuditLog,
} from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/queries.js";
import {
  type BillingAuditInput,
  billingAuditContext,
} from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { taxRateColumns } from "./columns.js";
import { TaxRateError } from "./errors.js";
import { lockTaxRateById } from "./queries.js";
import type {
  CreateTaxRateInput,
  TaxRate,
  TaxRateScope,
  UpdateTaxRateInput,
} from "./types.js";
import {
  normalizeCreateTaxRate,
  normalizeTaxRateChanges,
  normalizeTaxRateTarget,
} from "./validation.js";

async function lockTaxRateMerchant(
  trx: Transaction<Database>,
  scope: TaxRateScope,
) {
  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new TaxRateError("merchant_not_found");
  }

  return merchant;
}

async function auditTaxRate(
  trx: Transaction<Database>,
  rate: TaxRate,
  action: Extract<AuditAction, `tax_rate.${string}`>,
  input: BillingAuditInput,
): Promise<void> {
  const context = billingAuditContext(input);

  await appendAuditLog(trx, {
    merchant_id: rate.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "tax_rate", id: rate.id },
    metadata: {
      ...context.metadata,
      mode: rate.mode,
    },
  });
}

export async function createTaxRate(
  trx: Transaction<Database>,
  input: CreateTaxRateInput,
): Promise<TaxRate> {
  const values = normalizeCreateTaxRate(input);
  const merchant = await lockTaxRateMerchant(trx, values);

  if (!merchantMayOperate(merchant, values.mode)) {
    throw new TaxRateError("merchant_not_eligible");
  }

  const rate = await trx
    .insertInto("tax_rates")
    .values({
      ...values,
      active: true,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(taxRateColumns)
    .executeTakeFirstOrThrow();

  await auditTaxRate(trx, rate, "tax_rate.created", input);

  return rate;
}

export async function updateTaxRate(
  trx: Transaction<Database>,
  input: UpdateTaxRateInput,
): Promise<TaxRate> {
  const target = normalizeTaxRateTarget(input);
  const changes = normalizeTaxRateChanges(input);
  const merchant = await lockTaxRateMerchant(trx, target);
  const current = await lockTaxRateById(trx, target);

  if (!current) {
    throw new TaxRateError("tax_rate_not_found");
  }

  const detailsChanged =
    (changes.display_name !== undefined &&
      changes.display_name !== current.display_name) ||
    (changes.description !== undefined &&
      changes.description !== current.description);

  const nextActive = changes.active ?? current.active;
  const statusChanged = nextActive !== current.active;

  if (!detailsChanged && !statusChanged) {
    return current;
  }

  if (
    !merchantMayOperate(merchant, target.mode) &&
    (detailsChanged || nextActive)
  ) {
    throw new TaxRateError("merchant_not_eligible");
  }

  const rate = await trx
    .updateTable("tax_rates")
    .set({
      ...changes,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", target.merchant_id)
    .where("mode", "=", target.mode)
    .where("id", "=", target.tax_rate_id)
    .returning(taxRateColumns)
    .executeTakeFirstOrThrow();

  if (detailsChanged) {
    await auditTaxRate(trx, rate, "tax_rate.updated", input);
  }

  if (statusChanged) {
    await auditTaxRate(
      trx,
      rate,
      nextActive ? "tax_rate.reactivated" : "tax_rate.deactivated",
      input,
    );
  }

  return rate;
}