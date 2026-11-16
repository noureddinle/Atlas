import type {
  KybActionRequiredReasonCode,
  KybFacts,
  VerificationCaseKind,
  VerificationCaseStatus,
  VerificationProviderEnvironment,
} from "@software/contract";

export interface VerificationHostedLink {
  hostedUrl: string;
  expiresAt: Date;
}
export interface VerificationEvidence {
  refId: string;
  providerStatus: string;
  /** null means unknown provider status, never approval. */
  status: VerificationCaseStatus | null;
  facts: KybFacts | null;
  fixableReasons: KybActionRequiredReasonCode[];
}
export interface VerificationWebhook {
  refId: string;
  eventId: string;
}
export interface VerificationProvider {
  readonly code: string;
  readonly environment: VerificationProviderEnvironment;
  supportsLinkRenewal(kind: VerificationCaseKind): boolean;
  createHostedLink(
    refId: string,
    kind: VerificationCaseKind,
    signal?: AbortSignal,
  ): Promise<VerificationHostedLink>;
  /** Recovery must never silently create another business case. */
  recoverHostedLink(
    refId: string,
    kind: VerificationCaseKind,
    signal?: AbortSignal,
  ): Promise<VerificationHostedLink | null>;
  renewHostedLink(
    refId: string,
    kind: VerificationCaseKind,
    signal?: AbortSignal,
  ): Promise<VerificationHostedLink>;
  getEvidence(
    refId: string,
    kind: VerificationCaseKind,
    signal?: AbortSignal,
  ): Promise<VerificationEvidence>;
  verifyWebhook(
    body: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): VerificationWebhook;
}
export class VerificationProviderError extends Error {
  constructor(
    readonly code:
      | "unavailable"
      | "invalid_response"
      | "recovery_pending"
      | "renewal_unavailable"
      | "invalid_signature",
    readonly httpStatus?: number,
  ) {
    super(`Verification provider ${code}`);
    this.name = "VerificationProviderError";
  }
}
