import { CurrencySchema } from "@atlas/contract";
import {
  type AccountApplicationClaim,
  type DatabaseClient,
  findPaymentProviderById,
  type MainAccountOpeningClaim,
} from "@atlas/db";
import type {
  AccountOnboardingGateway,
  AccountOpeningGatewayInput,
  AccountOpeningGatewayResult,
  ApplicationGatewayInput,
  ApplicationGatewayResult,
} from "@atlas/gateways";
import {
  AccountOnboardingProcessingError,
  type ApplicationProviderResult,
  type MainAccountOpeningProviderResult,
} from "../../../modules/accounts/onboarding/index.js";
import type { WorkerProcessingOptions } from "../../types.js";

export interface AccountOnboardingProcessingOptions {
  db: DatabaseClient;
  resolveGatewayByCode(
    paymentProviderCode: string,
  ): AccountOnboardingGateway | Promise<AccountOnboardingGateway>;
}

function toApplicationResult(result: ApplicationGatewayResult): ApplicationProviderResult {
  return {
    merchant_id: result.merchantId,
    application_id: result.applicationId,
    payment_provider_id: result.paymentProviderId,
    provider_application_reference: result.providerApplicationReference,
    status: result.status,
  };
}

function toOpeningResult(
  result: AccountOpeningGatewayResult,
  claim: MainAccountOpeningClaim,
): MainAccountOpeningProviderResult {
  if (
    result === null ||
    typeof result !== "object" ||
    result.currency !== claim.main_account_opening.currency
  ) {
    throw new AccountOnboardingProcessingError("result_binding_mismatch");
  }

  const binding = {
    merchant_id: result.merchantId,
    main_account_opening_id: result.mainAccountOpeningId,
    payment_provider_id: result.paymentProviderId,
  };

  switch (result.status) {
    case "pending":
      return {
        ...binding,
        status: "pending",
        provider_account_reference: result.providerAccountReference,
      };
    case "active":
      return {
        ...binding,
        status: "active",
        provider_account_reference: result.providerAccountReference,
        rib_last4: result.ribLast4,
      };
    case "failed":
      return {
        ...binding,
        status: "failed",
        provider_account_reference: result.providerAccountReference,
      };
    default:
      throw new AccountOnboardingProcessingError("result_binding_mismatch");
  }
}

/** Adapts an injected partner gateway; no partner adapter ships with Atlas. */
export function createAccountOnboardingProcessing({
  db,
  resolveGatewayByCode,
}: AccountOnboardingProcessingOptions): Required<
  Pick<WorkerProcessingOptions, "accountApplications" | "mainAccountOpenings">
> {
  async function resolveGateway(paymentProviderId: number): Promise<AccountOnboardingGateway> {
    const provider = await findPaymentProviderById(db, paymentProviderId);
    if (!provider) throw new Error("Account onboarding partner was not found.");

    // Claimed operations still need recovery after provider deactivation.
    const gateway = await resolveGatewayByCode(provider.code);
    if (gateway.paymentProviderCode !== provider.code) {
      throw new Error("Account onboarding gateway does not match the stored partner.");
    }
    return gateway;
  }

  function applicationInput(claim: AccountApplicationClaim): ApplicationGatewayInput {
    const { application } = claim;
    return {
      merchantId: application.merchant_id,
      applicationId: application.id,
      paymentProviderId: application.payment_provider_id,
      idempotencyKey: claim.provider_idempotency_key,
      providerApplicationReference: application.provider_application_reference,
      business: {
        type: application.business_type,
        legalName: application.legal_name,
        registrationNumber: application.registration_number,
        taxIdentifier: application.tax_identifier,
        activity: application.activity,
        addressLine: application.address_line,
        city: application.city,
        expectedMonthlyVolumeMinor: application.expected_monthly_volume_minor,
        currency: CurrencySchema.parse(application.currency),
      },
    };
  }

  function openingInput(claim: MainAccountOpeningClaim): AccountOpeningGatewayInput {
    const account = claim.main_account_opening;
    return {
      merchantId: account.merchant_id,
      mainAccountOpeningId: account.id,
      paymentProviderId: account.payment_provider_id,
      currency: CurrencySchema.parse(account.currency),
      idempotencyKey: claim.provider_idempotency_key,
      providerApplicationReference: claim.provider_application_reference,
      providerAccountReference: account.provider_account_reference,
    };
  }

  return {
    accountApplications: {
      async submitApplication(claim, signal) {
        const input = applicationInput(claim);
        const gateway = await resolveGateway(input.paymentProviderId);
        return toApplicationResult(await gateway.submitApplication(input, signal));
      },
      async recoverApplication(claim, signal) {
        const input = applicationInput(claim);
        const gateway = await resolveGateway(input.paymentProviderId);
        const result = await gateway.recoverApplication(input, signal);
        return result === null ? null : toApplicationResult(result);
      },
    },
    mainAccountOpenings: {
      async submitAccountOpening(claim, signal) {
        const input = openingInput(claim);
        const gateway = await resolveGateway(input.paymentProviderId);
        return toOpeningResult(await gateway.submitAccountOpening(input, signal), claim);
      },
      async recoverAccountOpening(claim, signal) {
        const input = openingInput(claim);
        const gateway = await resolveGateway(input.paymentProviderId);
        const result = await gateway.recoverAccountOpening(input, signal);
        return result === null ? null : toOpeningResult(result, claim);
      },
    },
  };
}
