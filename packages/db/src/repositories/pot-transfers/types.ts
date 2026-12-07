import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor, AuditMetadata } from "../audit-logs/types.js";

export type PotTransfer = Selectable<Database["pot_transfers"]>;

export interface PotTransferScope {
  merchant_id: string;
}

export interface PotTransferTarget extends PotTransferScope {
  pot_transfer_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface RequestPotTransferInput extends PotTransferScope, Audited {
  source_account_id: string;
  destination_account_id: string;
  amount_minor: bigint;
  idempotency_key: string;
  source_earmark_id?: string | null;
  chat_action?: NonNullable<AuditMetadata["chat_action"]>;
}

export type CancelPotTransferInput = PotTransferTarget & Audited;

export interface PotTransferCommandResult {
  transfer: PotTransfer;
  replayed: boolean;
}

export interface ListPotTransfersInput extends PotTransferScope {
  /** Transfers where this Main or pot account is the source or destination. */
  account_id?: string;
  status?: PotTransfer["status"];
  limit?: number;
  after_pot_transfer_id?: string;
}

export interface PotTransferPage {
  items: PotTransfer[];
  next_cursor: string | null;
}

export type PotTransferProcessingInput = PotTransferTarget & Audited;

/** Partner references of each endpoint; null identifies the Main account. */
export interface PotTransferEndpoints {
  source_provider_pot_reference: string | null;
  destination_provider_pot_reference: string | null;
}

export interface PotTransferProcessingResult extends PotTransferEndpoints {
  transfer: PotTransfer;
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderPotTransferResultInput
  extends PotTransferProcessingInput,
    PotTransferEndpoints {
  payment_provider_id: number;
  provider_transfer_reference: string | null;
  amount_minor: bigint;
  currency: string;
}

export interface RecordPotTransferSubmissionInput extends PaymentProviderPotTransferResultInput {
  provider_transfer_reference: string;
}

export type ConfirmPotTransferSucceededInput = RecordPotTransferSubmissionInput;

export interface ConfirmPotTransferFailedInput extends PaymentProviderPotTransferResultInput {
  failure_code: Extract<PotTransfer["failure_code"], "provider_rejected" | "transfer_failed">;
}

export interface RejectPendingPotTransferInput extends PotTransferProcessingInput {
  failure_code: Extract<
    PotTransfer["failure_code"],
    "wallet_not_eligible" | "pot_not_eligible" | "limits_exceeded"
  >;
}
