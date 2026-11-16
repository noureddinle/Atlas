import type { VerificationCaseKind, VerificationCaseStatus } from "@software/contract";

export function mapVoveStatus(
  kind: VerificationCaseKind,
  value: string,
): VerificationCaseStatus | null {
  const statuses: Record<string, VerificationCaseStatus> =
    kind === "kyb"
      ? {
          NOT_STARTED: "pending",
          IN_PROGRESS: "pending",
          IN_REVIEW: "in_review",
          COMPLETED: "completed",
          REJECTED: "rejected",
        }
      : {
          open: "pending",
          "in-progress": "pending",
          in_progress: "pending",
          pending: "pending",
          successful: "verified",
          suspected: "in_review",
        };
  return Object.hasOwn(statuses, value) ? (statuses[value] ?? null) : null;
}
