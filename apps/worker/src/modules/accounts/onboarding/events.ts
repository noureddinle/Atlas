import { AccountApplicationSchema } from "@atlas/contract";
import type { AccountApplication, DatabaseTransaction, MainAccountOpening } from "@atlas/db";
import { appendOutboxEvent } from "@atlas/db";

/** Public snapshot of an application decision; partner references stay internal. */
export async function appendApplicationEvent(
  trx: DatabaseTransaction,
  application: AccountApplication,
  mainAccountOpening: MainAccountOpening | null,
): Promise<void> {
  if (application.status === "draft" || application.status === "submitted") return;

  await appendOutboxEvent(trx, {
    merchant_id: application.merchant_id,
    type: `account_application.${application.status}`,
    data: {
      accountApplication: AccountApplicationSchema.parse({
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
        mainAccountOpening:
          mainAccountOpening === null
            ? null
            : {
                id: mainAccountOpening.id,
                status: mainAccountOpening.status,
                mainAccountId: mainAccountOpening.wallet_id,
              },
        submittedAt: application.submitted_at?.toISOString() ?? null,
        underReviewAt: application.under_review_at?.toISOString() ?? null,
        decidedAt: application.decided_at?.toISOString() ?? null,
        createdAt: application.created_at.toISOString(),
        updatedAt: application.updated_at.toISOString(),
      }),
    },
  });
}
