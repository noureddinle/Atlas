import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";

export type Pot = Selectable<Database["pots"]>;

export type PotBalance = Pot & {
  available_minor: bigint;

  reserved_minor: bigint;
};

export interface PotScope {
  merchant_id: string;
}

export interface PotTarget extends PotScope {
  pot_id: string;
}

export interface PotWalletTarget extends PotScope {
  wallet_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreatePotInput extends PotWalletTarget, Audited {
  name: string;
  target_amount_minor?: bigint | null;
}

export interface UpdatePotInput extends PotTarget, Audited {
  name?: string;
  target_amount_minor?: bigint | null;
}

export type ClosePotInput = PotTarget & Audited;

export interface ClosePotResult extends PotCommandResult {
  /** True when an active pot now awaits a provider-confirmed closure. */
  closure_requested: boolean;
}

export type PotClosureInput = PotTarget & Audited;

export interface PotClosureClaim {
  pot: Pot & { provider_pot_reference: string };
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderPotClosureResultInput extends PotClosureInput {
  payment_provider_id: number;
  provider_pot_reference: string;
  /** Identifies the closure whose result is being recorded; NULL for pre-migration attempts. */
  closure_attempt_id: string | null;
}

export type PotOpeningInput = PotTarget & Audited;

export interface PotOpeningResult {
  pot: Pot;
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderPotOpeningResultInput extends PotOpeningInput {
  wallet_id: string;
  payment_provider_id: number;
  currency: string;
  provider_pot_reference: string | null;
}

export interface RecordPotOpeningSubmissionInput extends PaymentProviderPotOpeningResultInput {
  provider_pot_reference: string;
}

export interface ConfirmPotOpeningSucceededInput extends RecordPotOpeningSubmissionInput {
  /** Last four digits of the partner account identifier. */
  rib_last4: string;
}

export type ConfirmPotOpeningFailedInput = PaymentProviderPotOpeningResultInput;

export interface PotCommandResult {
  pot: Pot;
  replayed: boolean;
}
