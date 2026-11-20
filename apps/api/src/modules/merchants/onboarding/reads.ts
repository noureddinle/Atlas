import {
  type MerchantOnboardingResponse,
  MerchantOnboardingResponseSchema,
  merchantsContract,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findLatestVerificationCase,
  findMerchantOnboardingFinancialContext,
} from "@atlas/db";
import type { VerificationProvider } from "@atlas/gateways";
import { AppError } from "@atlas/shared";
import { type AuthContext, requireSessionPrincipal } from "../../auth/identity/index.js";
import {
  readMerchantKybSnapshot,
  type VerificationsServiceOptions,
} from "../../verifications/index.js";
import { requireMerchantAccess, requireMerchantActor } from "../access/index.js";
import {
  type FinancialOnboardingContext,
  getPaymentSetupStep,
  getPayoutAccountStep,
} from "./financials.js";
import { getBusinessVerificationStep } from "./kyb.js";
import { getPersonalVerificationStep } from "./kyc.js";
import { getBusinessProfileStep } from "./profile.js";

export interface MerchantOnboardingReadServiceOptions {
  db: DatabaseClient;
  verificationProvider?: Pick<VerificationProvider, "code" | "environment" | "supportsLinkRenewal">;
  /** Resolve stored routing metadata without provider calls or database writes. */
  resolveAccountVerificationProvider?: VerificationsServiceOptions["resolveProvider"];
}

export function createMerchantOnboardingReadService({
  db,
  verificationProvider,
  resolveAccountVerificationProvider,
}: MerchantOnboardingReadServiceOptions) {
  async function getOnboarding(context: AuthContext | null): Promise<MerchantOnboardingResponse> {
    const principal = requireSessionPrincipal(context);
    const { scope } = requireMerchantActor(context);

    return db
      .transaction()
      .setIsolationLevel("repeatable read")
      .setAccessMode("read only")
      .execute(async (trx) => {
        const session = await findActiveUserSessionById(
          trx,
          principal.user.id,
          principal.session.id,
        );

        if (!session) throw new AppError("unauthorized", "Authentication failed.");

        const merchant = await requireMerchantAccess(
          trx,
          principal.user.id,
          scope.merchant_id,
          merchantsContract.getOnboarding.config.access.roles,
        );

        const [business, personal, financials, accountVerificationProvider] = await Promise.all([
          readMerchantKybSnapshot(trx, { merchant, provider: verificationProvider }),
          verificationProvider && merchant.membership_role === "owner"
            ? findLatestVerificationCase(trx, {
                merchant_id: merchant.id,
                kind: "kyc",
                provider_environment: verificationProvider.environment,
                subject_user_id: principal.user.id,
              })
            : undefined,
          findMerchantOnboardingFinancialContext(trx, { ...scope, currency: "MAD" }),
          resolveAccountVerificationProvider?.(trx, {
            merchantId: merchant.id,
            mode: scope.mode,
          }),
        ]);

        const now = new Date();
        const profile = getBusinessProfileStep(merchant);
        const financialContext: FinancialOnboardingContext = {
          merchantStatus: merchant.status,
          mode: scope.mode,
          financials,
          accountVerificationProvider,
        };

        return MerchantOnboardingResponseSchema.parse({
          onboarding: {
            merchantId: merchant.id,
            mode: scope.mode,
            merchantStatus: merchant.status,
            kyb: business.assessment,
            steps: [
              profile,
              getBusinessVerificationStep({
                merchantId: merchant.id,
                merchantStatus: merchant.status,
                profileComplete: profile.status === "complete",
                provider: verificationProvider,
                verification: business.verification,
                assessment: business.assessment,
                now,
              }),
              getPersonalVerificationStep({
                merchantId: merchant.id,
                userId: principal.user.id,
                role: merchant.membership_role,
                provider: verificationProvider,
                verification: personal,
                now,
              }),
              getPayoutAccountStep(financialContext),
              getPaymentSetupStep(financialContext),
            ],
          },
        });
      });
  }

  return { getOnboarding };
}

export type MerchantOnboardingReadService = ReturnType<typeof createMerchantOnboardingReadService>;
