import type {
  BankVerification,
  BankVerificationDispatchResult,
  BankVerificationTarget,
  DatabaseClient,
} from "@software/db";

export type BankVerificationDispatch = Exclude<
  BankVerificationDispatchResult,
  { kind: "already_recorded" }
>;
export interface BankVerificationProviderResult extends BankVerificationTarget {
  provider_reference: string;
  status: BankVerification["status"];
}
export interface VerificationsServiceOptions {
  db: DatabaseClient;
  /** Authenticated normalized results bound to the stored bank/provider identity. */
  submitVerification(
    dispatch: BankVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<BankVerificationProviderResult>;
  recoverVerification(
    dispatch: BankVerificationDispatch,
    signal?: AbortSignal,
  ): Promise<BankVerificationProviderResult | null>;
}
export interface VerificationProcessingOutcome {
  verificationId: string;
  status: "pending" | "verified" | "rejected" | "expired" | "already_final";
}
