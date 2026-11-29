import { type DatabaseClient, findPaymentProviderById } from "@atlas/db";
import type { PotGateway } from "@atlas/gateways";
import type { WorkerProcessingOptions } from "../types.js";
import { createPotClosureGatewayCallbacks } from "./closure.js";
import { createPotOpeningGatewayCallbacks } from "./opening.js";
import { createPotTransferGatewayCallbacks } from "./transfers.js";

export interface PotsProcessingOptions {
  db: DatabaseClient;

  resolveGatewayByCode(paymentProviderCode: string): PotGateway | Promise<PotGateway>;
}

export function createPotsProcessing({
  db,
  resolveGatewayByCode,
}: PotsProcessingOptions): Required<
  Pick<WorkerProcessingOptions, "potOpenings" | "potTransfers" | "potClosures">
> {
  async function resolveGateway(paymentProviderId: number): Promise<PotGateway> {
    const provider = await findPaymentProviderById(db, paymentProviderId);

    if (!provider) {
      throw new Error("Pot payment provider was not found.");
    }

    // Claimed operations still need recovery after provider deactivation.
    const gateway = await resolveGatewayByCode(provider.code);

    if (gateway.paymentProviderCode !== provider.code) {
      throw new Error("Pot gateway does not match the stored payment provider.");
    }

    return gateway;
  }

  return {
    potOpenings: createPotOpeningGatewayCallbacks(resolveGateway),
    potTransfers: createPotTransferGatewayCallbacks(resolveGateway),
    potClosures: createPotClosureGatewayCallbacks(resolveGateway),
  };
}
