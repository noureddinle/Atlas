import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type BankVerification = Selectable<Database["bank_account_verifications"]>;

export type BankVerificationScope = Pick<
  BankVerification,
  "bank_account_id" | "merchant_id" | "acquirer_id" | "mode"
>;

export interface BankVerificationTarget extends BankVerificationScope {
  verification_id: string;
}

export type BankVerificationProviderReference = Pick<
  BankVerification,
  "acquirer_id" | "mode" | "provider_reference"
>;

export type CreateBankVerificationInput = BankVerificationScope &
  Pick<BankVerification, "method" | "provider_reference">;

export type ApplyPartnerBankVerificationResultInput = BankVerificationTarget &
  Pick<BankVerification, "provider_reference"> & {
    expected_status: BankVerification["status"];
    status: Exclude<BankVerification["status"], "pending">;
  };

export interface ListBankVerificationsInput extends BankVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface BankVerificationPage {
  items: BankVerification[];
  next_cursor: string | null;
}
