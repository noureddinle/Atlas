import type { MerchantParams } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, Payment, PublicPaymentLink } from "@atlas/db";
import type { PaymentGateway } from "@atlas/gateways";
import type { ResourceChangeSource } from "@atlas/infra";
import type { IdempotencyResponseEncryption } from "../../idempotency/index.js";
import type { ApiCrypto } from "../crypto/index.js";
import { createCheckoutLinksService } from "./links.js";
import { createCheckoutMerchantService } from "./merchant.js";
import { createCheckoutOriginsReadService, createCheckoutOriginsWriteService } from "./origins.js";
import { createCheckoutPaymentsService } from "./payments.js";
import { createCheckoutPublicService, createCheckoutStreamReadService } from "./public.js";
import { createCheckoutStreamService } from "./stream.js";

export interface CheckoutGatewayResolution {
  gateway: PaymentGateway;
  callbackUrl: string;
  allowedHostedOrigins: readonly string[];
}

export interface CheckoutServiceOptions {
  db: DatabaseClient;
  changes?: ResourceChangeSource;
  crypto: Pick<ApiCrypto, "fieldEncryptor" | "blindIndexer">;
  responseEncryption: IdempotencyResponseEncryption;
  publicCheckoutBaseUrl: string;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
  getAllowedRedirectOrigins(
    trx: DatabaseTransaction,
    scope: MerchantParams,
  ): Promise<readonly string[]>;
  resolveGateway?(payment: Payment): Promise<CheckoutGatewayResolution>;
  resolvePaymentLinkReturnUrls?(
    trx: DatabaseTransaction,
    link: PublicPaymentLink,
  ): Promise<{ successUrl: string; cancelUrl: string }>;
}

export function createCheckoutService(options: CheckoutServiceOptions) {
  const publicReads = createCheckoutPublicService(options);
  const streamReads = createCheckoutStreamReadService(options);
  const streams = createCheckoutStreamService({
    ...streamReads,
    ...(options.changes ? { changes: options.changes } : {}),
  });

  return {
    ...createCheckoutOriginsReadService(options),
    ...createCheckoutOriginsWriteService(options),
    ...createCheckoutMerchantService(options),
    ...publicReads,
    ...streams,
    ...createCheckoutPaymentsService(options),
    ...createCheckoutLinksService(options),
  };
}

export type CheckoutService = ReturnType<typeof createCheckoutService>;
