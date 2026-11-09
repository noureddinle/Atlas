export type BankVerificationMode = "test" | "live";

export type BankVerificationMethod = "name_check" | "test_transfer";

export type BankVerificationStatus = "pending" | "verified" | "rejected" | "expired";

export interface StartBankVerificationInput {
  /** Persisted operation key; reuse it for every retry. */
  idempotencyKey: string;

  /** Payment provider-issued merchant ID from stored configuration. */
  externalMerchantId: string;

  method: BankVerificationMethod;

  /** Transient plaintext for the payment provider call; never store in jobs or logs. */
  account: {
    holderName: string;
    rib: string;
  };
}

export interface BankVerificationResult {
  providerReference: string;
  status: BankVerificationStatus;
}

export interface BankVerificationGateway {
  readonly paymentProviderCode: string;
  readonly mode: BankVerificationMode;
  readonly supportedMethods: readonly BankVerificationMethod[];

  startBankVerification(input: StartBankVerificationInput): Promise<BankVerificationResult>;
}
