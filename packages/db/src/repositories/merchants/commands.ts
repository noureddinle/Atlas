import { MerchantTaxProfileSchema } from "@software/contract";
import { sql, type Transaction, type Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantColumns } from "./columns.js";
import { lockMerchantById } from "./queries.js";
import type {
  ChangeMerchantStatusInput,
  CreateMerchantInput,
  Merchant,
  UpdateMerchantDraftInput,
  UpdateMerchantProfileInput,
} from "./types.js";

function profileChanges(input: UpdateMerchantProfileInput): Updateable<Database["merchants"]> {
  const changes: Updateable<Database["merchants"]> = {};

  if (input.display_name !== undefined) {
    changes.display_name = input.display_name;
  }

  if (input.activity !== undefined) {
    changes.activity = input.activity;
  }

  if (input.city !== undefined) {
    changes.city = input.city;
  }

  if (input.logo_url !== undefined) {
    changes.logo_url = input.logo_url;
  }

  const taxProfile = input.tax_profile;

  if (taxProfile !== undefined) {
    const parsed = MerchantTaxProfileSchema.safeParse({
      identifiantFiscal: taxProfile?.identifiant_fiscal,
      vatStatus: taxProfile?.vat_status,
      vatExemptionReason: taxProfile?.vat_exemption_reason,
      vatExemptionReference: taxProfile?.vat_exemption_reference,
    });

    if (!parsed.success) {
      throw new RangeError("Invalid merchant VAT profile");
    }

    const profile = parsed.data;

    changes.identifiant_fiscal = profile.identifiantFiscal;
    changes.vat_status = profile.vatStatus;
    changes.vat_exemption_reason = profile.vatExemptionReason;
    changes.vat_exemption_reference = profile.vatExemptionReference;
  }

  return changes;
}

export function createMerchant(
  trx: Transaction<Database>,
  input: CreateMerchantInput,
): Promise<Merchant> {
  return trx
    .insertInto("merchants")
    .values({
      type: input.type,
      legal_name: input.legal_name,
      display_name: input.display_name,
      ice: input.ice ?? null,
      rc_number: input.rc_number ?? null,
      ae_number: input.ae_number ?? null,
      activity: input.activity ?? null,
      city: input.city ?? null,
      logo_url: input.logo_url ?? null,
      status: "draft",
      approved_at: null,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(merchantColumns)
    .executeTakeFirstOrThrow();
}

export async function updateMerchantProfile(
  trx: Transaction<Database>,
  merchantId: string,
  input: UpdateMerchantProfileInput,
): Promise<Merchant | undefined> {
  const merchant = await lockMerchantById(trx, merchantId);
  if (!merchant) return undefined;
  const changes = profileChanges(input);
  if (Object.keys(changes).length === 0) return merchant;

  return trx
    .updateTable("merchants")
    .set({ ...changes, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", merchantId)
    .returning(merchantColumns)
    .executeTakeFirst();
}

export async function updateMerchantDraft(
  trx: Transaction<Database>,
  merchantId: string,
  input: UpdateMerchantDraftInput,
): Promise<Merchant | undefined> {
  const merchant = await lockMerchantById(trx, merchantId);
  if (merchant?.status !== "draft") return undefined;

  const changes = profileChanges(input);
  if (input.legal_name !== undefined) changes.legal_name = input.legal_name;
  if (input.ice !== undefined) changes.ice = input.ice;
  if (input.rc_number !== undefined) changes.rc_number = input.rc_number;
  if (input.ae_number !== undefined) changes.ae_number = input.ae_number;
  if (Object.keys(changes).length === 0) return merchant;

  return trx
    .updateTable("merchants")
    .set({ ...changes, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", merchantId)
    .where("status", "=", "draft")
    .returning(merchantColumns)
    .executeTakeFirst();
}

export function changeMerchantStatus(
  trx: Transaction<Database>,
  input: ChangeMerchantStatusInput,
): Promise<Merchant | undefined> {
  return trx
    .updateTable("merchants")
    .set({
      status: input.status,
      approved_at:
        input.status === "approved"
          ? sql<Date>`coalesce(approved_at, statement_timestamp())`
          : sql<Date | null>`approved_at`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", input.merchant_id)
    .where("status", "=", input.expected_status)
    .returning(merchantColumns)
    .executeTakeFirst();
}
