import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";

export type AccountVerification = Selectable<Database["account_verifications"]>;

export type AccountVerificationScope = Pick<
  AccountVerification,
  "account_id" | "merchant_id" | "payment_provider_id"
>;

export interface AccountVerificationTarget extends AccountVerificationScope {
  verification_id: string;
}

export type AccountVerificationProviderReference = Pick<
  AccountVerification,
  "payment_provider_id"
> & {
  provider_reference: string;
};

export type CreateAccountVerificationInput = AccountVerificationScope &
  Pick<AccountVerification, "method"> & { provider_reference: string };

export type CreateAccountVerificationRequestInput = AccountVerificationScope &
  Pick<AccountVerification, "method">;

export type AccountVerificationDispatchResult =
  | {
      kind: "claimed" | "recovery_required";
      verification: AccountVerification;
      /** Stable provider retry key derived from the verification UUID. */
      provider_idempotency_key: string;
    }
  | {
      kind: "already_recorded";
      verification: AccountVerification;
    };

export type ApplyAccountVerificationResultInput = AccountVerificationTarget & {
  provider_reference: string;
  expected_status: AccountVerification["status"];
  status: Exclude<AccountVerification["status"], "pending">;
};

export interface ListAccountVerificationsInput extends AccountVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface AccountVerificationPage {
  items: AccountVerification[];
  next_cursor: string | null;
}

export interface RecordAccountVerificationSubmissionInput extends AccountVerificationTarget {
  provider_reference: string;
}

export interface AccountVerificationSubmissionResult {
  verification: AccountVerification;
  replayed: boolean;
}

export type MerchantAccountVerificationScope = Omit<
  AccountVerificationScope,
  "payment_provider_id"
>;

export interface MerchantAccountVerificationTarget extends MerchantAccountVerificationScope {
  verification_id: string;
}

export type MerchantAccountVerification = AccountVerification & {
  payment_provider_code: string;
};

export interface ListMerchantAccountVerificationsInput extends MerchantAccountVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface MerchantAccountVerificationPage {
  items: MerchantAccountVerification[];
  next_cursor: string | null;
}
