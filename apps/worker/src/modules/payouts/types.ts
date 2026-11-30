import type {
  DatabaseClient,
  PaymentProviderPayoutResultInput,
  PayoutFailureCode,
  PayoutProcessingResult,
  ConfirmPayoutReturnedInput,
} from "@atlas/db";

type PayoutResultBinding = Omit<PaymentProviderPayoutResultInput, "actor" | "request_id"> & {
  /** The adapter must verify the actual destination against this stored recipient. */
  account_id: string;
};

export type PayoutProviderResult = PayoutResultBinding &
  (
    | { status: "pending" }
    | { status: "paid"; paid_at: Date }
    /** A definitive provider result guaranteeing that this transfer cannot subsequently pay. */
    | { status: "failed"; failure_code: PayoutFailureCode }
  );

export type PayoutProviderReturnResult = PayoutResultBinding &
  Pick<
    ConfirmPayoutReturnedInput,
    "provider_return_reference" | "reason_code" | "returned_at"
  >;

export interface PayoutsServiceOptions {
  db: DatabaseClient;
  /** Authenticated, normalized results bound to the stored instruction and recipient. */
  submitPayout(claim: PayoutProcessingResult, signal?: AbortSignal): Promise<PayoutProviderResult>;
  recoverPayout(
    claim: PayoutProcessingResult,
    signal?: AbortSignal,
  ): Promise<PayoutProviderResult | null>;
}

export interface PayoutProcessingOutcome {
  payoutId: string;
  status: "pending" | "paid" | "failed" | "already_final";
  eventsCreated: number;
}

export interface PayoutReturnOutcome {
  payoutId: string;
  replayed: boolean;
  eventsCreated: number;
}