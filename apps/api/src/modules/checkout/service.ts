import type { MerchantModeParams } from "@software/contract";
import type { DatabaseClient, DatabaseTransaction, Payment, PublicPaymentLink } from "@software/db";
import type { PaymentGateway } from "@software/gateways";
import type { IdempotencyResponseEncryption } from "../../idempotency/index.js";
import type { ApiCrypto } from "../crypto/index.js";
import { createCheckoutLinksService } from "./links.js";
import { createCheckoutMerchantService } from "./merchant.js";
import { createCheckoutOriginsReadService, createCheckoutOriginsWriteService } from "./origins.js";
import { createCheckoutPaymentsService } from "./payments.js";
import { createCheckoutPublicService } from "./public.js";
import { createCheckoutStreamService } from "./stream.js";

export interface CheckoutGatewayResolution {
  gateway: PaymentGateway;
  callbackUrl: string;
  allowedHostedOrigins: readonly string[];
}

export interface CheckoutServiceOptions {
  db: DatabaseClient;
  crypto: Pick<ApiCrypto, "fieldEncryptor" | "blindIndexer">;
  responseEncryption: IdempotencyResponseEncryption;
  publicCheckoutBaseUrl: string;
  getAllowedRedirectOrigins(
    trx: DatabaseTransaction,
    scope: MerchantModeParams,
  ): Promise<readonly string[]>;
  resolveGateway?(payment: Payment): Promise<CheckoutGatewayResolution>;
  resolvePaymentLinkReturnUrls?(
    trx: DatabaseTransaction,
    link: PublicPaymentLink,
  ): Promise<{ successUrl: string; cancelUrl: string }>;
}

export function createCheckoutService(options: CheckoutServiceOptions) {
  const publicReads = createCheckoutPublicService(options);
  const streams = createCheckoutStreamService(publicReads);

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
