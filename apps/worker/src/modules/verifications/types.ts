import type {
  DatabaseClient,
  RecipientVerification,
  RecipientVerificationDispatchResult,
  RecipientVerificationTarget,
} from "@atlas/db";

export type RecipientVerificationDispatch = Exclude<
  RecipientVerificationDispatchResult,
  { kind: "already_recorded" }
>;
export interface RecipientVerificationProviderResult extends RecipientVerificationTarget {
  provider_reference: string;
  status: RecipientVerification["status"];
}
export interface VerificationsServiceOptions {
  db: DatabaseClient;
  /** Authenticated normalized results bound to the stored bank/provider identity. */
  submitVerification(
    dispatch: RecipientVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<RecipientVerificationProviderResult>;
  recoverVerification(
    dispatch: RecipientVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<RecipientVerificationProviderResult | null>;
}
export interface VerificationProcessingOutcome {
  verificationId: string;
  status: "pending" | "verified" | "rejected" | "expired" | "already_final";
}
