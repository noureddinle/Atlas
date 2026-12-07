import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { mainAccountOpeningColumns } from "./columns.js";

type MainAccountOpeningRow = Selectable<Database["main_account_openings"]>;

export type MainAccountOpening = Pick<
  MainAccountOpeningRow,
  (typeof mainAccountOpeningColumns)[number]
>;

export interface MainAccountOpeningScope {
  merchant_id: string;
}

export interface MainAccountOpeningTarget extends MainAccountOpeningScope {
  main_account_opening_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateMainAccountOpeningInput extends MainAccountOpeningScope, Audited {
  application_id: string;
}

export type MainAccountOpeningInput = MainAccountOpeningTarget & Audited;

export interface MainAccountOpeningClaim {
  main_account_opening: MainAccountOpening;
  provider_application_reference: string;
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderMainAccountOpeningResultInput extends MainAccountOpeningInput {
  payment_provider_id: number;
  provider_account_reference: string | null;
}

export interface RecordMainAccountOpeningSubmissionInput
  extends PaymentProviderMainAccountOpeningResultInput {
  provider_account_reference: string;
}

export interface ConfirmMainAccountOpeningActivatedInput
  extends RecordMainAccountOpeningSubmissionInput {
  /** Last four digits of the partner Main account identifier. */
  rib_last4: string;
}

export interface MainAccountOpeningCommandResult {
  main_account_opening: MainAccountOpening;
  replayed: boolean;
}
