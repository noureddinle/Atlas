import {
  type CreateMerchantBody,
  type Merchant as MerchantDto,
  MerchantSchema,
  type MerchantTaxSettings as MerchantTaxSettingsDto,
  MerchantTaxSettingsSchema,
  type UpdateMerchantDraftBody,
  type UpdateMerchantProfileBody,
} from "@software/contract";

import type {
  CreateMerchantInput,
  Merchant,
  MerchantTaxSettings,
  UpdateMerchantDraftInput,
  UpdateMerchantProfileInput,
} from "@software/db";

export function toMerchantDto(merchant: Merchant): MerchantDto {
  return MerchantSchema.parse({
    id: merchant.id,
    type: merchant.type,
    status: merchant.status,
    legalName: merchant.legal_name,
    displayName: merchant.display_name,
    ice: merchant.ice,
    identifiantFiscal: merchant.identifiant_fiscal,
    vatStatus: merchant.vat_status,
    vatExemptionReason: merchant.vat_exemption_reason,
    vatExemptionReference: merchant.vat_exemption_reference,
    rcNumber: merchant.rc_number,
    aeNumber: merchant.ae_number,
    activity: merchant.activity,
    city: merchant.city,
    logoUrl: merchant.logo_url,
    approvedAt: merchant.approved_at?.toISOString() ?? null,
    createdAt: merchant.created_at.toISOString(),
    updatedAt: merchant.updated_at.toISOString(),
  });
}

export function toCreateMerchantInput(input: CreateMerchantBody): CreateMerchantInput {
  return {
    type: input.type,
    legal_name: input.legalName,
    display_name: input.displayName,
    ice: input.ice ?? null,
    rc_number: input.rcNumber ?? null,
    ae_number: input.aeNumber ?? null,
    activity: input.activity ?? null,
    city: input.city ?? null,
    logo_url: input.logoUrl ?? null,
  };
}

export function toMerchantProfileChanges(
  input: UpdateMerchantProfileBody,
): UpdateMerchantProfileInput {
  const changes: UpdateMerchantProfileInput = {};

  if (input.displayName !== undefined) {
    changes.display_name = input.displayName;
  }

  if (input.activity !== undefined) {
    changes.activity = input.activity;
  }

  if (input.city !== undefined) {
    changes.city = input.city;
  }

  if (input.logoUrl !== undefined) {
    changes.logo_url = input.logoUrl;
  }

  const taxProfile = input.taxProfile;

  if (taxProfile !== undefined) {
    changes.tax_profile = {
      identifiant_fiscal: taxProfile.identifiantFiscal,
      vat_status: taxProfile.vatStatus,
      vat_exemption_reason: taxProfile.vatExemptionReason,
      vat_exemption_reference: taxProfile.vatExemptionReference,
    };
  }

  return changes;
}

export function toMerchantDraftChanges(input: UpdateMerchantDraftBody): UpdateMerchantDraftInput {
  const changes: UpdateMerchantDraftInput = {};

  if (input.legalName !== undefined) {
    changes.legal_name = input.legalName;
  }

  if (input.ice !== undefined) {
    changes.ice = input.ice;
  }

  if (input.rcNumber !== undefined) {
    changes.rc_number = input.rcNumber;
  }

  if (input.aeNumber !== undefined) {
    changes.ae_number = input.aeNumber;
  }

  return changes;
}

export function toMerchantTaxSettingsDto(settings: MerchantTaxSettings): MerchantTaxSettingsDto {
  return MerchantTaxSettingsSchema.parse({
    merchantId: settings.merchant_id,
    mode: settings.mode,
    defaultTaxRateId: settings.default_tax_rate_id,
  });
}
