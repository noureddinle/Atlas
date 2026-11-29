import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { businessAccountColumns } from "./columns.js";

type BusinessAccountRow = Selectable<Database["business_accounts"]>;

export type BusinessAccount = Pick<BusinessAccountRow, (typeof businessAccountColumns)[number]>;

export interface BusinessAccountScope {
  merchant_id: string;
}

export interface BusinessAccountTarget extends BusinessAccountScope {
  business_account_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateBusinessAccountOpeningInput extends BusinessAccountScope, Audited {
  application_id: string;
}

export type BusinessAccountOpeningInput = BusinessAccountTarget & Audited;

export interface BusinessAccountOpeningClaim {
  business_account: BusinessAccount;
  provider_application_reference: string;
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderBusinessAccountResultInput extends BusinessAccountOpeningInput {
  payment_provider_id: number;
  provider_account_reference: string | null;
}

export interface RecordBusinessAccountSubmissionInput
  extends PaymentProviderBusinessAccountResultInput {
  provider_account_reference: string;
}

export interface ConfirmBusinessAccountActivatedInput extends RecordBusinessAccountSubmissionInput {
  /** Last four digits of the partner Main account identifier. */
  rib_last4: string;
}

export interface BusinessAccountCommandResult {
  business_account: BusinessAccount;
  replayed: boolean;
}
