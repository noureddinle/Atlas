import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { TaxRateError } from "../tax-rates/errors.js";
import { lockTaxRateForBilling } from "../tax-rates/queries.js";
import { lockMerchantById } from "./queries.js";
import type {
  MerchantTaxSettings,
  MerchantTaxSettingsScope,
  UpdateMerchantTaxSettingsInput,
} from "./types.js";

const taxSettingsColumns = [
  "merchant_id",
  "mode",
  "default_tax_rate_id",
] as const satisfies readonly (keyof Database["merchant_tax_settings"])[];

export function findMerchantTaxSettings(
  db: Kysely<Database>,
  input: MerchantTaxSettingsScope,
): Promise<MerchantTaxSettings | undefined> {
  const scope = billingScope(input);

  return db
    .selectFrom("merchant_tax_settings")
    .select(taxSettingsColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export async function updateMerchantTaxSettings(
  trx: Transaction<Database>,
  input: UpdateMerchantTaxSettingsInput,
): Promise<MerchantTaxSettings> {
  const scope = billingScope(input);
  const defaultTaxRateId =
    input.default_tax_rate_id === null ? null : billingUuid(input.default_tax_rate_id);

  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new TaxRateError("merchant_not_found");
  }

  if (defaultTaxRateId !== null) {
    if (!merchantMayOperate(merchant, scope.mode)) {
      throw new TaxRateError("merchant_not_eligible");
    }

    if (merchant.vat_status === "unknown") {
      throw new TaxRateError("vat_status_unknown");
    }

    if (merchant.vat_status !== "registered") {
      throw new TaxRateError("vat_not_registered");
    }

    const rate = await lockTaxRateForBilling(trx, {
      ...scope,
      tax_rate_id: defaultTaxRateId,
    });

    if (!rate) {
      throw new TaxRateError("tax_rate_not_found");
    }

    if (!rate.active) {
      throw new TaxRateError("tax_rate_inactive");
    }
  }

  return trx
    .insertInto("merchant_tax_settings")
    .values({
      ...scope,
      default_tax_rate_id: defaultTaxRateId,
    })
    .onConflict((conflict) =>
      conflict.columns(["merchant_id", "mode"]).doUpdateSet({
        default_tax_rate_id: defaultTaxRateId,
        updated_at: sql<Date>`statement_timestamp()`,
      }),
    )
    .returning(taxSettingsColumns)
    .executeTakeFirstOrThrow();
}
