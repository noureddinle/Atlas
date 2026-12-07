import type { Currency, MerchantType } from "@atlas/contract";
import type { Minor } from "@atlas/shared";

export interface ApplicationGatewayContext {
  merchantId: string;
  applicationId: string;
  paymentProviderId: number;
}

/** Business details only: identity documents stay with the partner's hosted flows. */
export interface ApplicationGatewayInput extends ApplicationGatewayContext {
  idempotencyKey: string;
  providerApplicationReference: string | null;
  business: {
    type: MerchantType;
    legalName: string;
    registrationNumber: string;
    taxIdentifier: string | null;
    activity: string;
    addressLine: string;
    city: string;
    expectedMonthlyVolumeMinor: Minor;
    currency: Currency;
  };
}

/** Normalized partner decision bound to the submitted application. */
export type ApplicationGatewayResult = ApplicationGatewayContext & {
  providerApplicationReference: string;
  status: "under_review" | "approved" | "rejected";
};

export interface AccountOpeningGatewayContext {
  merchantId: string;
  mainAccountOpeningId: string;
  paymentProviderId: number;
  currency: Currency;
}

export interface AccountOpeningGatewayInput extends AccountOpeningGatewayContext {
  idempotencyKey: string;
  providerApplicationReference: string;
  providerAccountReference: string | null;
}

export type AccountOpeningGatewayResult = AccountOpeningGatewayContext &
  (
    | { status: "pending"; providerAccountReference: string }
    | {
        status: "active";
        providerAccountReference: string;
        /** Last four digits of the partner Main account identifier. */
        ribLast4: string;
      }
    /** Definitive: this opening cannot later become active. */
    | { status: "failed"; providerAccountReference: string | null }
  );

export interface AccountOnboardingGateway {
  readonly paymentProviderCode: string;

  /** Forward idempotencyKey to the partner. Timeouts must throw. */
  submitApplication(
    input: ApplicationGatewayInput,
    signal?: AbortSignal,
  ): Promise<ApplicationGatewayResult>;

  /** Current decision for the same application; null means it is unknown. */
  recoverApplication(
    input: ApplicationGatewayInput,
    signal?: AbortSignal,
  ): Promise<ApplicationGatewayResult | null>;

  /** Forward idempotencyKey to the partner. Timeouts must throw. */
  submitAccountOpening(
    input: AccountOpeningGatewayInput,
    signal?: AbortSignal,
  ): Promise<AccountOpeningGatewayResult>;

  /** Look up the same opening; null means its outcome is unknown. */
  recoverAccountOpening(
    input: AccountOpeningGatewayInput,
    signal?: AbortSignal,
  ): Promise<AccountOpeningGatewayResult | null>;
}
