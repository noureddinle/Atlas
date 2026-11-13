export type AccountVerificationMode = "test" | "live";

export type AccountVerificationMethod = "name_check" | "test_transfer";

export type AccountVerificationStatus = "pending" | "verified" | "rejected" | "expired";

export interface StartAccountVerificationInput {
  /** Persisted operation key; reuse it for every retry. */
  idempotencyKey: string;

  /** Payment provider-issued merchant ID from stored configuration. */
  externalMerchantId: string;

  method: AccountVerificationMethod;

  /** Transient plaintext for the payment provider call; never store in jobs or logs. */
  account: {
    holderName: string;
    rib: string;
  };
}

export interface AccountVerificationResult {
  providerReference: string;
  status: AccountVerificationStatus;
}

export interface AccountVerificationGateway {
  readonly paymentProviderCode: string;
  readonly mode: AccountVerificationMode;
  readonly supportedMethods: readonly AccountVerificationMethod[];

  startAccountVerification(
    input: StartAccountVerificationInput,
  ): Promise<AccountVerificationResult>;
}
