import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";
import type { verificationColumns } from "./columns.js";

type VerificationRow = Selectable<Database["merchant_verifications"]>;

export type MerchantVerification = Pick<VerificationRow, (typeof verificationColumns)[number]>;

export type VerificationStatus = VerificationRow["status"];

export type VerificationLevel = NonNullable<VerificationRow["level"]>;

export type MerchantVerificationScope = Pick<
  VerificationRow,
  "merchant_id" | "payment_provider_id" | "mode"
>;

export type VerificationProviderReference = Pick<
  VerificationRow,
  "payment_provider_id" | "mode" | "provider_reference"
>;

export interface MerchantVerificationTarget extends MerchantVerificationScope {
  verification_id: string;
}

export type CreateMerchantVerificationInput = MerchantVerificationScope &
  Pick<VerificationRow, "method" | "provider_reference">;

export type PaymentProviderVerificationResult =
  | { status: "verified"; level: VerificationLevel }
  | { status: "rejected" | "expired"; level: null };

export type ApplyIdentityVerificationResultInput = MerchantVerificationTarget &
  Pick<VerificationRow, "provider_reference"> & {
    expected_status: VerificationStatus;
  } & PaymentProviderVerificationResult;

export interface ListMerchantVerificationsInput extends MerchantVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface VerificationPage {
  items: MerchantVerification[];
  next_cursor: string | null;
}
