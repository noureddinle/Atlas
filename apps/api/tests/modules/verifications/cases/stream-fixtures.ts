import { HostedVerificationCaseResponseSchema } from "@atlas/contract";
import type { AuthContext } from "../../../../src/modules/auth/identity/index.js";

export const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
export const merchantId = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
export const context = {
  principal: { kind: "session", user: { id }, session: { id } },
  merchant: { merchantId, role: "owner" },
} as AuthContext;
export const pending = HostedVerificationCaseResponseSchema.parse({
  verification: {
    id,
    kind: "kyc",
    status: "pending",
    providerEnvironment: "sandbox",
    hostedUrl: "https://verification.invalid/kyc/synthetic",
    hostedUrlExpiresAt: "2026-11-16T01:00:00.000Z",
    createdAt: "2026-11-16T00:00:00.000Z",
    updatedAt: "2026-11-16T00:00:00.000Z",
  },
});
export const review = HostedVerificationCaseResponseSchema.parse({
  verification: { ...pending.verification, status: "in_review" },
});
export const completed = HostedVerificationCaseResponseSchema.parse({
  verification: {
    ...pending.verification,
    status: "verified",
    hostedUrl: null,
    hostedUrlExpiresAt: null,
  },
});
export const target = {
  resource: "verification_case" as const,
  merchantId,
  resourceId: id,
  providerEnvironment: "sandbox" as const,
};
