import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { MainAccountOpening } from "../main-account-openings/types.js";
import type { accountApplicationColumns } from "./columns.js";

type AccountApplicationRow = Selectable<Database["account_applications"]>;

export type AccountApplication = Pick<
  AccountApplicationRow,
  (typeof accountApplicationColumns)[number]
>;

export type AccountApplicationStatus = AccountApplication["status"];

export interface AccountApplicationScope {
  merchant_id: string;
}

export interface AccountApplicationTarget extends AccountApplicationScope {
  application_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface AccountApplicationDetails {
  activity: string;
  address_line: string;
  city: string;
  expected_monthly_volume_minor: bigint;
}

export interface CreateAccountApplicationInput
  extends AccountApplicationScope,
    AccountApplicationDetails,
    Audited {
  /** The configured partner; legal identity is copied from the merchant. */
  payment_provider_id: number;
  created_by: string;
}

export interface UpdateAccountApplicationInput
  extends AccountApplicationTarget,
    Partial<AccountApplicationDetails>,
    Audited {}

export interface SubmitAccountApplicationInput extends AccountApplicationTarget, Audited {
  submitted_by: string;
}

export type AccountApplicationProcessingInput = AccountApplicationTarget & Audited;

export interface AccountApplicationClaim {
  application: AccountApplication;
  /** True only for the first dispatch; later attempts look up the same request. */
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface PaymentProviderApplicationResultInput extends AccountApplicationProcessingInput {
  payment_provider_id: number;
  provider_application_reference: string;
  status: "under_review" | "approved" | "rejected";
}

export interface AccountApplicationResult {
  application: AccountApplication;
  /** Created in the same transaction when the partner approves. */
  main_account_opening: MainAccountOpening | null;
  changed: boolean;
}

export interface ListAccountApplicationsInput extends AccountApplicationScope {
  limit?: number;
  after_application_id?: string;
}

export interface AccountApplicationPage {
  items: AccountApplication[];
  next_cursor: string | null;
}
