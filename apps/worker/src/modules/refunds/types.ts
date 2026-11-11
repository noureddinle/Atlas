import type {
  DatabaseClient,
  PaymentProviderRefundResultInput,
  RefundFailureCode,
  RefundProcessingResult,
} from "@software/db";

type RefundResultBinding = Omit<
  PaymentProviderRefundResultInput,
  "actor" | "request_id" | "provider_refund_reference"
>;

export type RefundProviderResult = RefundResultBinding &
  (
    | { status: "pending"; provider_refund_reference: string }
    | { status: "succeeded"; provider_refund_reference: string; succeeded_at: Date }
    /** Definitive rejection guaranteeing this instruction cannot subsequently refund. */
    | {
        status: "failed";
        provider_refund_reference: string | null;
        failure_code: RefundFailureCode;
      }
  );

export interface RefundsServiceOptions {
  db: DatabaseClient;
  /** Authenticate results and enforce the stored account, payment and idempotency key. */
  submitRefund(claim: RefundProcessingResult, signal?: AbortSignal): Promise<RefundProviderResult>;
  /** Look up or safely resume the same instruction; null means its outcome is unknown. */
  recoverRefund(
    claim: RefundProcessingResult,
    signal?: AbortSignal,
  ): Promise<RefundProviderResult | null>;
}

export interface RefundProcessingOutcome {
  refundId: string;
  status: "pending" | "succeeded" | "failed" | "already_final";
  eventsCreated: number;
}
