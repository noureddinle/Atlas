import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";

export type RecipientVerification = Selectable<Database["recipient_verifications"]>;

export type RecipientVerificationScope = Pick<
  RecipientVerification,
  "recipient_id" | "merchant_id" | "payment_provider_id"
>;

export interface RecipientVerificationTarget extends RecipientVerificationScope {
  verification_id: string;
}

export type RecipientVerificationProviderReference = Pick<
  RecipientVerification,
  "payment_provider_id"
> & {
  provider_reference: string;
};

export type CreateRecipientVerificationInput = RecipientVerificationScope &
  Pick<RecipientVerification, "method"> & { provider_reference: string };

export type CreateRecipientVerificationRequestInput = RecipientVerificationScope &
  Pick<RecipientVerification, "method">;

export type RecipientVerificationDispatchResult =
  | {
      kind: "claimed" | "recovery_required";
      verification: RecipientVerification;
      /** Stable provider retry key derived from the verification UUID. */
      provider_idempotency_key: string;
    }
  | {
      kind: "already_recorded";
      verification: RecipientVerification;
    };

export type ApplyRecipientVerificationResultInput = RecipientVerificationTarget & {
  provider_reference: string;
  expected_status: RecipientVerification["status"];
  status: Exclude<RecipientVerification["status"], "pending">;
};

export interface ListRecipientVerificationsInput extends RecipientVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface RecipientVerificationPage {
  items: RecipientVerification[];
  next_cursor: string | null;
}

export interface RecordRecipientVerificationSubmissionInput extends RecipientVerificationTarget {
  provider_reference: string;
}

export interface RecipientVerificationSubmissionResult {
  verification: RecipientVerification;
  replayed: boolean;
}

export type MerchantRecipientVerificationScope = Omit<
  RecipientVerificationScope,
  "payment_provider_id"
>;

export interface MerchantRecipientVerificationTarget extends MerchantRecipientVerificationScope {
  verification_id: string;
}

export type MerchantRecipientVerification = RecipientVerification & {
  payment_provider_code: string;
};

export interface ListMerchantRecipientVerificationsInput
  extends MerchantRecipientVerificationScope {
  limit?: number;
  after_verification_id?: string;
}

export interface MerchantRecipientVerificationPage {
  items: MerchantRecipientVerification[];
  next_cursor: string | null;
}
