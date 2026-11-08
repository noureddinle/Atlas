import {
  type CreateMerchantBody,
  type Merchant as MerchantDto,
  MerchantSchema,
  type UpdateMerchantDraftBody,
  type UpdateMerchantProfileBody,
} from "@software/contract";
import type {
  CreateMerchantInput,
  Merchant,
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

export function toCreateMerchantInput(
  input: CreateMerchantBody,
): CreateMerchantInput {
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

  return changes;
}

export function toMerchantDraftChanges(
  input: UpdateMerchantDraftBody,
): UpdateMerchantDraftInput {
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