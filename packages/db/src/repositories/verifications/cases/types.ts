import type {
  VerificationCaseKind,
  VerificationCaseStatus,
  VerificationProviderEnvironment,
} from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";
import type { verificationCaseColumns } from "./columns.js";

type CaseRow = Selectable<Database["verification_cases"]>;

type CaseProjection = Pick<CaseRow, (typeof verificationCaseColumns)[number]>;

export type VerificationCase = Omit<CaseProjection, "kind" | "status" | "provider_environment"> & {
  kind: VerificationCaseKind;
  status: VerificationCaseStatus;
  provider_environment: VerificationProviderEnvironment;
};

export type VerificationCaseScope = Pick<CaseRow, "merchant_id">;

export interface VerificationCaseTarget extends VerificationCaseScope {
  verification_id: string;
}

export interface CreateVerificationCaseInput extends VerificationCaseTarget {
  kind: VerificationCaseKind;
  provider_code: string;
  /** Server-configured provider provenance, independent of payment mode. */
  provider_environment: VerificationProviderEnvironment;
  subject_user_id?: string;
}

export interface FindLatestVerificationCaseInput extends VerificationCaseScope {
  kind: VerificationCaseKind;
  provider_environment: VerificationProviderEnvironment;
  subject_user_id?: string;
}

export interface VerificationCaseLeaseTarget extends VerificationCaseTarget {
  lease_token: string;
  expected_version: number;
}
