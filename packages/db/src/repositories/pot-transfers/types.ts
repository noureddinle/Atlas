import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { PotTarget } from "../pots/types.js";

export type PotTransfer = Selectable<Database["pot_transfers"]>;

export interface PotTransferTarget extends PotTarget {
  pot_transfer_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface RequestPotTransferInput extends PotTarget, Audited {
  direction: PotTransfer["direction"];
  amount_minor: bigint;
  idempotency_key: string;
  source_earmark_id?: string | null;
}

export type CancelPotTransferInput = PotTransferTarget & Audited;

export interface PotTransferCommandResult {
  transfer: PotTransfer;
  replayed: boolean;
}

export interface ListPotTransfersInput extends PotTarget {
  status?: PotTransfer["status"];
  direction?: PotTransfer["direction"];
  limit?: number;
  after_pot_transfer_id?: string;
}

export interface PotTransferPage {
  items: PotTransfer[];
  next_cursor: string | null;
}

export type PotTransferProcessingInput = PotTransferTarget & Audited;

export interface PotTransferProcessingResult {
  transfer: PotTransfer;
  claimed: boolean;
  provider_idempotency_key: string;
  provider_pot_reference: string;
}

export interface PaymentProviderPotTransferResultInput
  extends PotTransferProcessingInput {
  payment_provider_id: number;
  provider_pot_reference: string;
  provider_transfer_reference: string | null;
  direction: PotTransfer["direction"];
  amount_minor: bigint;
  currency: string;
}

export interface RecordPotTransferSubmissionInput
  extends PaymentProviderPotTransferResultInput {
  provider_transfer_reference: string;
}

export type ConfirmPotTransferSucceededInput =
  RecordPotTransferSubmissionInput;

export interface ConfirmPotTransferFailedInput
  extends PaymentProviderPotTransferResultInput {
  failure_code: Extract<
    PotTransfer["failure_code"],
    "provider_rejected" | "transfer_failed"
  >;
}

export interface RejectPendingPotTransferInput
  extends PotTransferProcessingInput {
  failure_code: Extract<
    PotTransfer["failure_code"],
    "wallet_not_eligible" | "pot_not_eligible" | "limits_exceeded"
  >;
}