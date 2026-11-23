import {
  HostedPaymentRedirectSchema,
  HttpsUrlSchema,
  IdempotencyKeySchema,
  type PayCheckoutBody,
  PayCheckoutBodySchema,
  type PayCheckoutResponse,
  PayCheckoutResponseSchema,
} from "@atlas/contract";
import { sha256 } from "@atlas/crypto";
import {
  type CheckoutPaymentDispatch,
  findCheckoutSessionByTokenHash,
  lockCheckoutSessionForPayment,
  prepareCheckoutPayment,
  recordCheckoutPaymentRedirect,
  withTransaction,
} from "@atlas/db";
import type { CreatePaymentResult } from "@atlas/gateways";
import { AppError } from "@atlas/shared";
import { executeExternalIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { createCustomerEncryption } from "../customers/index.js";
import { createCheckoutCustomerResolver } from "./customers.js";
import { decryptCheckoutRedirect, encryptCheckoutRedirect } from "./encryption.js";
import { throwCheckoutError } from "./errors.js";
import { requireCheckoutPrincipal } from "./public.js";
import type { CheckoutGatewayResolution, CheckoutServiceOptions } from "./service.js";
import { hashCheckoutToken } from "./tokens.js";
import { assertRedirectOrigins } from "./validation.js";

function recoveryPending(): AppError {
  return new AppError(
    "service_unavailable",
    "Payment initiation is awaiting provider recovery. Retry with the same key.",
  );
}

function normalizeRedirect(
  result: CreatePaymentResult,
  dispatch: CheckoutPaymentDispatch,
  config: CheckoutGatewayResolution,
): PayCheckoutResponse {
  const parsed = HostedPaymentRedirectSchema.safeParse(
    result.formFields === undefined
      ? { method: "GET", url: result.redirectUrl }
      : { method: "POST", url: result.redirectUrl, fields: result.formFields },
  );
  if (!parsed.success || result.orderRef !== dispatch.payment.order_ref) {
    throw new AppError("gateway_error", "Payment provider returned an invalid hosted redirect.");
  }
  try {
    assertRedirectOrigins(config.allowedHostedOrigins, [parsed.data.url]);
  } catch {
    throw new AppError("gateway_error", "Payment provider returned an invalid hosted redirect.");
  }
  return { redirect: parsed.data };
}

export function createCheckoutPaymentsService(options: CheckoutServiceOptions) {
  const { db, crypto, responseEncryption, resolveGateway, getAllowedRedirectOrigins } = options;

  const customerEncryption = createCustomerEncryption({
    encryptor: crypto.fieldEncryptor,
    indexer: crypto.blindIndexer,
  });

  const resolveCustomer = createCheckoutCustomerResolver({
    encryption: customerEncryption,
  });

  async function dispatchPayment(dispatch: CheckoutPaymentDispatch): Promise<PayCheckoutResponse> {
    // The redirect is bound to the encryption version stored on the session row.
    const binding = {
      merchant_id: dispatch.session.merchant_id,
      checkout_session_id: dispatch.session.id,
      payment_id: dispatch.payment.id,
    };
    if (dispatch.redirect_encrypted !== null) {
      return decryptCheckoutRedirect(dispatch.redirect_encrypted, binding, responseEncryption);
    }
    if (!resolveGateway) {
      throw new AppError("service_unavailable", "Checkout payment provider is not configured.");
    }
    const config = await resolveGateway(dispatch.payment);
    const callback = HttpsUrlSchema.safeParse(config.callbackUrl);
    if (
      !callback.success ||
      dispatch.session.success_url === null ||
      dispatch.session.cancel_url === null
    ) {
      throw new AppError("service_unavailable", "Checkout payment routing is unavailable.");
    }
    const input = {
      idempotencyKey: dispatch.provider_idempotency_key,
      orderRef: dispatch.payment.order_ref,
      amountMinor: dispatch.payment.amount_minor,
      currency: "MAD" as const,
      successUrl: dispatch.session.success_url,
      cancelUrl: dispatch.session.cancel_url,
      callbackUrl: callback.data,
    };
    let result: CreatePaymentResult | null;
    try {
      result = dispatch.claimed
        ? await config.gateway.createPayment(input)
        : ((await config.gateway.recoverPayment?.(input)) ?? null);
    } catch {
      throw recoveryPending();
    }
    if (result === null) throw recoveryPending();
    const response = normalizeRedirect(result, dispatch, config);
    const encrypted = await encryptCheckoutRedirect(response, binding, responseEncryption);
    const stored = await withTransaction(db, (trx) =>
      recordCheckoutPaymentRedirect(trx, {
        merchant_id: binding.merchant_id,
        checkout_session_id: binding.checkout_session_id,
        payment_id: binding.payment_id,
        redirect_encrypted: encrypted,
      }),
    );
    return decryptCheckoutRedirect(stored, binding, responseEncryption);
  }

  async function pay(
    context: AuthContext | null,
    token: string,
    body: PayCheckoutBody,
    key: string,
  ): Promise<PayCheckoutResponse> {
    if (context?.principal.kind !== "checkout_token")
      throw new AppError("unauthorized", "Checkout authentication failed.");
    if (!resolveGateway) {
      throw new AppError("service_unavailable", "Checkout payment provider is not configured.");
    }
    const parsed = PayCheckoutBodySchema.safeParse(body);
    const parsedKey = IdempotencyKeySchema.safeParse(key);
    if (!parsed.success || !parsedKey.success)
      throw new AppError("validation_error", "Invalid checkout details or Idempotency-Key.");
    const tokenHash = hashCheckoutToken(token);
    const session = await findCheckoutSessionByTokenHash(db, tokenHash);
    if (!session) throw new AppError("unauthorized", "Checkout authentication failed.");
    requireCheckoutPrincipal(context, session);
    const target = {
      merchant_id: session.merchant_id,
      checkout_session_id: session.id,
      public_token_hash: tokenHash,
    };
    // Each public capability gets its own key namespace. Neither raw token nor customer data enters the path/key.
    const scopedKey = `checkout:${sha256(JSON.stringify(["checkout-pay", session.id, parsedKey.data]))}`;
    const input = parsed.data;
    try {
      return await executeExternalIdempotently<PayCheckoutResponse, CheckoutPaymentDispatch>({
        db,
        scope: { merchant_id: session.merchant_id },
        key: scopedKey,
        method: "POST",
        path: `/v1/public/checkout/${session.id}/pay`,
        body: input,
        responseCode: 200,
        responseSchema: PayCheckoutResponseSchema,
        responseEncryption,
        authorize: async (trx) => {
          const current = await lockCheckoutSessionForPayment(trx, target);
          if (current.success_url === null || current.cancel_url === null)
            throw new AppError("service_unavailable", "Checkout payment routing is unavailable.");
          const origins = await getAllowedRedirectOrigins(trx, {
            merchantId: current.merchant_id,
          });
          assertRedirectOrigins(origins, [current.success_url, current.cancel_url]);
        },
        prepare: (trx) =>
          prepareCheckoutPayment(
            trx,
            {
              ...target,
              actor: { kind: "system", name: "api" },
              idempotency_key: scopedKey,
              customer: {
                ...(input.customerName === undefined ? {} : { name: input.customerName }),
                ...(input.customerEmail === undefined ? {} : { email: input.customerEmail }),
                ...(input.customerPhone === undefined ? {} : { phone: input.customerPhone }),
              },
            },
            resolveCustomer,
          ),
        execute: dispatchPayment,
      });
    } catch (error) {
      throwCheckoutError(error);
    }
  }
  return { pay };
}
