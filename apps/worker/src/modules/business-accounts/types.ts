import type {
  AccountApplicationClaim,
  BusinessAccountOpeningClaim,
  BusinessAccountTarget,
  DatabaseClient,
  DatabaseTransaction,
  PaymentProviderApplicationResultInput,
  PaymentProviderBusinessAccountResultInput,
} from "@atlas/db";

/** Normalized partner decision bound to the stored application. */
export type ApplicationProviderResult = Omit<
  PaymentProviderApplicationResultInput,
  "actor" | "request_id"
>;

export interface AccountApplicationsServiceOptions {
  db: DatabaseClient;
  /** Submit using the claim's stable provider_idempotency_key. */
  submitApplication(
    claim: AccountApplicationClaim,
    signal?: AbortSignal,
  ): Promise<ApplicationProviderResult>;
  /** Current decision for the same application; null means it is unknown. */
  recoverApplication(
    claim: AccountApplicationClaim,
    signal?: AbortSignal,
  ): Promise<ApplicationProviderResult | null>;
}

export interface AccountApplicationsProcessorOptions extends AccountApplicationsServiceOptions {
  /** Enqueues the opening in the transaction that records the approval. */
  enqueueOpening(trx: DatabaseTransaction, target: BusinessAccountTarget): Promise<void>;
}

export interface AccountApplicationProcessingOutcome {
  applicationId: string;
  status: "submitted" | "under_review" | "approved" | "rejected";
  eventsCreated: number;
}

type OpeningResultBinding = Omit<
  PaymentProviderBusinessAccountResultInput,
  "actor" | "request_id" | "provider_account_reference"
>;

export type BusinessAccountOpeningProviderResult = OpeningResultBinding &
  (
    | { status: "pending"; provider_account_reference: string }
    | { status: "active"; provider_account_reference: string; rib_last4: string }
    /** Definitive: this opening cannot later become active. */
    | { status: "failed"; provider_account_reference: string | null }
  );

export interface BusinessAccountOpeningsServiceOptions {
  db: DatabaseClient;
  submitAccountOpening(
    claim: BusinessAccountOpeningClaim,
    signal?: AbortSignal,
  ): Promise<BusinessAccountOpeningProviderResult>;
  recoverAccountOpening(
    claim: BusinessAccountOpeningClaim,
    signal?: AbortSignal,
  ): Promise<BusinessAccountOpeningProviderResult | null>;
}

export interface BusinessAccountOpeningProcessingOutcome {
  businessAccountId: string;
  status: "pending" | "active" | "failed" | "already_final";
}
