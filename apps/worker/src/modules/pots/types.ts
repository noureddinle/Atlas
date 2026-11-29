import type {
  ConfirmPotTransferFailedInput,
  DatabaseClient,
  PaymentProviderPotClosureResultInput,
  PaymentProviderPotOpeningResultInput,
  PaymentProviderPotTransferResultInput,
  PotClosureClaim,
  PotOpeningResult,
  PotTransferProcessingResult,
} from "@atlas/db";

type PotOpeningResultBinding = Omit<
  PaymentProviderPotOpeningResultInput,
  "actor" | "request_id" | "provider_pot_reference"
>;

export type PotOpeningProviderResult = PotOpeningResultBinding &
  (
    | {
        status: "pending";
        provider_pot_reference: string;
      }
    | {
        status: "active";
        provider_pot_reference: string;
        rib_last4: string;
      }
    /** Definitive rejection: this opening cannot later become active. */
    | {
        status: "failed";
        provider_pot_reference: string | null;
      }
  );

export interface PotOpeningsServiceOptions {
  db: DatabaseClient;

  /** Submit using the claim's stable provider_idempotency_key. */
  submitPotOpening(
    claim: PotOpeningResult,
    signal?: AbortSignal,
  ): Promise<PotOpeningProviderResult>;

  /** Recover the same instruction; null means its outcome is unknown. */
  recoverPotOpening(
    claim: PotOpeningResult,
    signal?: AbortSignal,
  ): Promise<PotOpeningProviderResult | null>;
}

export interface PotOpeningProcessingOutcome {
  potId: string;
  status: "pending" | "active" | "failed" | "already_final";
}

type PotTransferResultBinding = Omit<
  PaymentProviderPotTransferResultInput,
  "actor" | "request_id" | "provider_transfer_reference"
>;

export type PotTransferProviderResult = PotTransferResultBinding &
  (
    | {
        status: "pending";
        provider_transfer_reference: string;
      }
    | {
        status: "succeeded";
        provider_transfer_reference: string;
      }
    /** Definitive result guaranteeing this transfer cannot later succeed. */
    | {
        status: "failed";
        provider_transfer_reference: string | null;
        failure_code: ConfirmPotTransferFailedInput["failure_code"];
      }
  );

export interface PotTransfersServiceOptions {
  db: DatabaseClient;

  /** Submit using the claim's stable provider_idempotency_key. */
  submitPotTransfer(
    claim: PotTransferProcessingResult,
    signal?: AbortSignal,
  ): Promise<PotTransferProviderResult>;

  /** Recover the same instruction; null means its outcome is unknown. */
  recoverPotTransfer(
    claim: PotTransferProcessingResult,
    signal?: AbortSignal,
  ): Promise<PotTransferProviderResult | null>;
}

export interface PotTransferProcessingOutcome {
  potTransferId: string;
  status: "pending" | "succeeded" | "failed" | "already_final";
}
type PotClosureResultBinding = Omit<PaymentProviderPotClosureResultInput, "actor" | "request_id">;

/** "refused" is definitive: the partner keeps the pot open. */
export type PotClosureProviderResult = PotClosureResultBinding & {
  status: "pending" | "closed" | "refused";
};

export interface PotClosuresServiceOptions {
  db: DatabaseClient;

  /** Submit using the claim's stable provider_idempotency_key. */
  submitPotClosure(claim: PotClosureClaim, signal?: AbortSignal): Promise<PotClosureProviderResult>;

  /** Recover the same closure; null means its outcome is unknown. */
  recoverPotClosure(
    claim: PotClosureClaim,
    signal?: AbortSignal,
  ): Promise<PotClosureProviderResult | null>;
}

export interface PotClosureProcessingOutcome {
  potId: string;
  status: "pending" | "closed" | "active" | "already_final";
}
