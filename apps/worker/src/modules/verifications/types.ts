import type {
  AccountVerification,
  AccountVerificationDispatchResult,
  AccountVerificationTarget,
  DatabaseClient,
} from "@software/db";

export type AccountVerificationDispatch = Exclude<
  AccountVerificationDispatchResult,
  { kind: "already_recorded" }
>;
export interface AccountVerificationProviderResult extends AccountVerificationTarget {
  provider_reference: string;
  status: AccountVerification["status"];
}
export interface VerificationsServiceOptions {
  db: DatabaseClient;
  /** Authenticated normalized results bound to the stored bank/provider identity. */
  submitVerification(
    dispatch: AccountVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<AccountVerificationProviderResult>;
  recoverVerification(
    dispatch: AccountVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<AccountVerificationProviderResult | null>;
}
export interface VerificationProcessingOutcome {
  verificationId: string;
  status: "pending" | "verified" | "rejected" | "expired" | "already_final";
}
