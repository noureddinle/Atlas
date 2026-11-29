import {
  type AccountApplication as AccountApplicationDto,
  AccountApplicationSchema,
} from "@atlas/contract";
import type { AccountApplication, BusinessAccount } from "@atlas/db";

export function toAccountApplicationDto(
  application: AccountApplication,
  businessAccount: BusinessAccount | null,
): AccountApplicationDto {
  return AccountApplicationSchema.parse({
    id: application.id,
    merchantId: application.merchant_id,
    status: application.status,
    businessType: application.business_type,
    legalName: application.legal_name,
    registrationNumber: application.registration_number,
    taxIdentifier: application.tax_identifier,
    activity: application.activity,
    addressLine: application.address_line,
    city: application.city,
    expectedMonthlyVolumeMinor: application.expected_monthly_volume_minor.toString(),
    businessAccount:
      businessAccount === null
        ? null
        : {
            id: businessAccount.id,
            status: businessAccount.status,
            mainAccountId: businessAccount.wallet_id,
          },
    submittedAt: application.submitted_at?.toISOString() ?? null,
    underReviewAt: application.under_review_at?.toISOString() ?? null,
    decidedAt: application.decided_at?.toISOString() ?? null,
    createdAt: application.created_at.toISOString(),
    updatedAt: application.updated_at.toISOString(),
  });
}
