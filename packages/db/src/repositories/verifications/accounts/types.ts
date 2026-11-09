import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";

export type BankVerification = Selectable<Database["bank_account_verifications"]>;

export type BankVerificationScope = Pick<
  BankVerification,
  "bank_account_id" | "merchant_id" | "payment_provider_id" | "mode"
>;

export interface BankVerificationTarget extends BankVerificationScope {
  verification_id: string;
}

export type BankVerificationProviderReference = Pick<
  BankVerification,
  "payment_provider_id" | "mode"
> & {
  provider_reference: string;
};

export type CreateBankVerificationInput = BankVerificationScope &
  Pick<BankVerification, "method"> & { provider_reference: string };

export type CreateBankVerificationRequestInput = BankVerificationScope &
  Pick<BankVerification, "method">;

export type BankVerificationDispatchResult =
  | {
      kind: "claimed" | "recovery_required";
      verification: BankVerification;
      provider_idempotency_key: string;
    }
  | {
      kind: "already_recorded";
      verification: BankVerification;
    };

export type ApplyBankVerificationResultInput = BankVerificationTarget & {
  provider_reference: string;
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

export interface RecordBankVerificationSubmissionInput extends BankVerificationTarget {
  provider_reference: string;
}

export interface BankVerificationSubmissionResult {
  verification: BankVerification;
  replayed: boolean;
}

export type MerchantBankVerificationScope = Omit<BankVerificationScope, "payment_provider_id">;

export interface MerchantBankVerificationTarget extends MerchantBankVerificationScope {
  verification_id: string;
}

export type MerchantBankVerification = BankVerification & {
  payment_provider_code: string;
};

export interface ListMerchantBankVerificationsInput extends MerchantBankVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface MerchantBankVerificationPage {
  items: MerchantBankVerification[];
  next_cursor: string | null;
}
