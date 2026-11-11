import type { DatabaseClient, PaymentClaimResult } from "@software/db";

export interface PaymentsServiceOptions {
  db: DatabaseClient;

  /** Use provider_idempotency_key and persist the handoff before resolving. */
  submitPayment(claim: PaymentClaimResult, signal?: AbortSignal): Promise<void>;

  /** Recover and persist the same instruction; false means its outcome is unknown. */
  recoverPayment(claim: PaymentClaimResult, signal?: AbortSignal): Promise<boolean>;
}

export interface PaymentProcessingResult {
  status: "submitted" | "recovered" | "already_final";
  paymentId: string;
  eventsCreated: number;
}
