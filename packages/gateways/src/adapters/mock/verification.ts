import {
  type KybActionRequiredReasonCode,
  type KybFacts,
  UNKNOWN_KYB_FACTS,
  type VerificationCaseKind,
  type VerificationCaseStatus,
} from "@software/contract";
import {
  type VerificationProvider,
  VerificationProviderError,
} from "../../verifications/hosted.js";

/** Explicit test double. No scenario ever verifies a person or business by default. */
export function createMockVerificationProvider() {
  const links = new Map<string, { hostedUrl: string; expiresAt: Date }>();
  const results = new Map<
    string,
    {
      status: VerificationCaseStatus;
      facts: KybFacts | null;
      fixableReasons: KybActionRequiredReasonCode[];
    }
  >();
  const createLink = async (refId: string, kind: VerificationCaseKind) => {
    const link = {
      hostedUrl: `https://verification.invalid/${kind}/${refId}`,
      expiresAt: new Date(Date.now() + 1800000),
    };
    links.set(refId, link);
    return link;
  };
  const provider: VerificationProvider = {
    code: "mock",
    environment: "sandbox",
    supportsLinkRenewal: () => true,
    createHostedLink: createLink,
    renewHostedLink: createLink,
    recoverHostedLink: async (refId) => links.get(refId) ?? null,
    async getEvidence(refId, kind) {
      const result = results.get(refId);
      return {
        refId,
        providerStatus: result?.status ?? "pending",
        status: result?.status ?? "pending",
        facts: kind === "kyb" ? (result?.facts ?? { ...UNKNOWN_KYB_FACTS }) : null,
        fixableReasons: result?.fixableReasons ?? [],
      };
    },
    verifyWebhook() {
      throw new VerificationProviderError("invalid_signature");
    },
  };
  return {
    provider,
    setResult(
      refId: string,
      status: VerificationCaseStatus,
      facts: KybFacts | null = null,
      fixableReasons: KybActionRequiredReasonCode[] = [],
    ) {
      results.set(refId, { status, facts, fixableReasons });
    },
  };
}
