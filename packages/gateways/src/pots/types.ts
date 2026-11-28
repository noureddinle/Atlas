import type {
  Currency,
  PotTransferDirection,
  PotTransferFailureCode,
} from "@atlas/contract";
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
        status: "pending" | "active";
        providerPotReference: string;
      }
    /** Definitive rejection: this opening cannot later become active. */
    | {
        status: "failed";
        providerPotReference: string | null;
      }
  );

export interface PotTransferGatewayContext extends PotGatewayContext {
  potTransferId: string;
  providerPotReference: string;
  direction: PotTransferDirection;
  amountMinor: Minor;
}

export interface PotTransferGatewayInput extends PotTransferGatewayContext {
  idempotencyKey: string;
  providerTransferReference: string | null;
}

/** Verify the actual pot, direction, amount and currency before returning. */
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
        failureCode: Extract<
          PotTransferFailureCode,
          "provider_rejected" | "transfer_failed"
        >;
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