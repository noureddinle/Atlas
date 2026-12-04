import type {
  ConfirmPayoutReturnedInput,
  DatabaseClient,
  PaymentProviderPayoutResultInput,
  PayoutFailureCode,
  PayoutProcessingResult,
} from "@atlas/db";

type PayoutResultBinding = Omit<PaymentProviderPayoutResultInput, "actor" | "request_id"> & {
  /** The adapter must verify the actual destination against this stored recipient. */
  account_id: string;
};

export type PayoutProviderResult = PayoutResultBinding &
  (
    | { status: "pending" }
    | { status: "paid"; paid_at: Date }
    | { status: "failed"; failure_code: PayoutFailureCode }
  );

export type PayoutProviderReturnResult = PayoutResultBinding &
  Pick<
    ConfirmPayoutReturnedInput,
    "provider_return_reference" | "reason_code" | "returned_at"
  >;

export interface PayoutsServiceOptions {
  db: DatabaseClient;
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

export interface PayoutReturnFeedPage {
  /** Authenticated, normalized returns bound to the stored instruction and recipient. */
  items: PayoutProviderReturnResult[];
  /** Opaque provider token for the next page of the same window, or null when done. */
  nextPage: string | null;
}

export interface PayoutReturnsServiceOptions {
  db: DatabaseClient;
  fetchPayoutReturns(
    input: { since: Date; page: string | null },
    signal?: AbortSignal,
  ): Promise<PayoutReturnFeedPage>;
}