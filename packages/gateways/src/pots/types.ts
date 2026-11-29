import type { Currency, TransferFailureCode } from "@atlas/contract";
import type { Minor } from "@atlas/shared";

export interface PotGatewayContext {
  merchantId: string;
  walletId: string;
  potId: string;
  paymentProviderId: number;
  currency: Currency;
}

export interface PotOpeningGatewayInput extends PotGatewayContext {
  idempotencyKey: string;
  providerPotReference: string | null;
}

/** Authenticated provider facts bound to the requested operation. */
export type PotOpeningGatewayResult = PotGatewayContext &
  (
    | {
        status: "pending";
        providerPotReference: string;
      }
    | {
        status: "active";
        providerPotReference: string;
        /** Last four digits of the partner account identifier. */
        ribLast4: string;
      }
    /** Definitive rejection: this opening cannot later become active. */
    | {
        status: "failed";
        providerPotReference: string | null;
      }
  );

export interface PotClosureGatewayInput extends PotGatewayContext {
  idempotencyKey: string;
  providerPotReference: string;
}

export type PotClosureGatewayResult = PotGatewayContext & {
  providerPotReference: string;
  /** "refused" is definitive: the partner keeps the pot open. */
  status: "pending" | "closed" | "refused";
};

/** A transfer endpoint: the relationship's Main account or one of its pots. */
export type PotTransferEndpoint =
  | { kind: "main" }
  | { kind: "pot"; potId: string; providerPotReference: string };

export interface PotTransferGatewayContext {
  merchantId: string;
  walletId: string;
  potTransferId: string;
  paymentProviderId: number;
  currency: Currency;
  source: PotTransferEndpoint;
  destination: PotTransferEndpoint;
  amountMinor: Minor;
}

export interface PotTransferGatewayInput extends PotTransferGatewayContext {
  idempotencyKey: string;
  providerTransferReference: string | null;
}

/** Verify the actual endpoints, amount and currency before returning. */
export type PotTransferGatewayResult = PotTransferGatewayContext &
  (
    | {
        status: "pending" | "succeeded";
        providerTransferReference: string;
      }
    /** Definitive result: this transfer cannot later succeed. */
    | {
        status: "failed";
        providerTransferReference: string | null;
        failureCode: Extract<TransferFailureCode, "provider_rejected" | "transfer_failed">;
      }
  );

export interface PotGateway {
  readonly paymentProviderCode: string;

  /** Forward idempotencyKey to the provider. Timeouts must throw. */
  submitPotOpening(
    input: PotOpeningGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotOpeningGatewayResult>;

  /** Look up the same instruction; null means the outcome is unknown. */
  recoverPotOpening(
    input: PotOpeningGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotOpeningGatewayResult | null>;

  /** Forward idempotencyKey to the provider. Timeouts must throw. */
  submitPotClosure(
    input: PotClosureGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotClosureGatewayResult>;

  /** Look up the same closure request; null means the outcome is unknown. */
  recoverPotClosure(
    input: PotClosureGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotClosureGatewayResult | null>;

  /** Forward idempotencyKey to the provider. Timeouts must throw. */
  submitPotTransfer(
    input: PotTransferGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotTransferGatewayResult>;

  /** Look up the same instruction; null means the outcome is unknown. */
  recoverPotTransfer(
    input: PotTransferGatewayInput,
    signal?: AbortSignal,
  ): Promise<PotTransferGatewayResult | null>;
}
