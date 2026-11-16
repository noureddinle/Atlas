import {
  UuidSchema,
  VerificationCaseKindSchema,
  VerificationCaseStatusSchema,
  VerificationProviderEnvironmentSchema,
} from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";
import type { verificationCaseColumns } from "./columns.js";
import type {
  CreateVerificationCaseInput,
  FindLatestVerificationCaseInput,
  VerificationCase,
  VerificationCaseTarget,
} from "./types.js";

type CaseProjection = Pick<
  Selectable<Database["verification_cases"]>,
  (typeof verificationCaseColumns)[number]
>;

export function verificationCaseUuid(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new RangeError("Verification identifiers must be UUIDs");
  }

  return parsed.data.toLowerCase();
}

export function normalizeVerificationCaseTarget(
  input: VerificationCaseTarget,
): VerificationCaseTarget {
  return {
    merchant_id: verificationCaseUuid(input.merchant_id),
    verification_id: verificationCaseUuid(input.verification_id),
  };
}

export function normalizeLatestVerificationCaseInput(
  input: FindLatestVerificationCaseInput,
): FindLatestVerificationCaseInput {
  if ((input.kind === "kyc") !== (input.subject_user_id !== undefined)) {
    throw new RangeError(
      "Personal verification requires its subject; business verification has no user subject",
    );
  }
  return {
    merchant_id: verificationCaseUuid(input.merchant_id),
    kind: VerificationCaseKindSchema.parse(input.kind),
    provider_environment: VerificationProviderEnvironmentSchema.parse(input.provider_environment),
    ...(input.subject_user_id === undefined
      ? {}
      : { subject_user_id: verificationCaseUuid(input.subject_user_id) }),
  };
}

/** Accept only rows selected using verificationCaseColumns. */
export function toVerificationCase(row: CaseProjection | undefined): VerificationCase | undefined {
  if (!row) return undefined;

  return {
    ...row,
    kind: VerificationCaseKindSchema.parse(row.kind),
    status: VerificationCaseStatusSchema.parse(row.status),
    provider_environment: VerificationProviderEnvironmentSchema.parse(row.provider_environment),
  };
}

export function normalizeCreateVerificationCaseInput(
  input: CreateVerificationCaseInput,
): CreateVerificationCaseInput {
  if (
    typeof input.provider_code !== "string" ||
    !/^[a-z][a-z0-9_]{0,63}$/.test(input.provider_code)
  ) {
    throw new RangeError("Verification provider code must be a lowercase technical identifier");
  }

  return {
    ...normalizeLatestVerificationCaseInput(input),
    verification_id: verificationCaseUuid(input.verification_id),
    provider_code: input.provider_code,
  };
}
