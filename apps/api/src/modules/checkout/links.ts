import {
  HttpUrlSchema,
  IdempotencyKeySchema,
  type OpenPaymentLinkBody,
  OpenPaymentLinkBodySchema,
  type OpenPaymentLinkResponse,
  OpenPaymentLinkResponseSchema,
  PaymentLinkSlugSchema,
} from "@software/contract";
import { sha256 } from "@software/crypto";
import {
  calculateCheckoutQuote,
  createCheckoutSession,
  findPublicPaymentLinkBySlug,
  findWalletByScope,
  lockPublicPaymentLinkBySlug,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { throwCheckoutError } from "./errors.js";
import type { CheckoutServiceOptions } from "./service.js";
import { createCheckoutToken, createCheckoutUrlBuilder } from "./tokens.js";
import { assertRedirectOrigins } from "./validation.js";

const MAX_INT64 = 9223372036854775807n;

export function createCheckoutLinksService({
  db,
  responseEncryption,
  publicCheckoutBaseUrl,
  getAllowedRedirectOrigins,
  resolvePaymentLinkReturnUrls,
}: CheckoutServiceOptions) {
  const checkoutUrl = createCheckoutUrlBuilder(publicCheckoutBaseUrl);

  async function openPaymentLink({
    slug,
    body,
    key,
  }: {
    slug: string;
    body: OpenPaymentLinkBody;
    key: string;
  }): Promise<OpenPaymentLinkResponse> {
    const parsedSlug = PaymentLinkSlugSchema.safeParse(slug);
    const parsedBody = OpenPaymentLinkBodySchema.safeParse(body);
    const parsedKey = IdempotencyKeySchema.safeParse(key);
    if (!parsedSlug.success || !parsedBody.success || !parsedKey.success) {
      throw new AppError("validation_error", "Invalid payment-link checkout request.");
    }
    const input = parsedBody.data;
    if (
      input.amountMinor !== undefined &&
      (input.amountMinor.length > 19 || BigInt(input.amountMinor) > MAX_INT64)
    ) {
      throw new AppError("validation_error", "Checkout amount exceeds the supported range.");
    }

    const link = await findPublicPaymentLinkBySlug(db, parsedSlug.data);
    if (!link) throw new AppError("not_found", "Payment link not found.");
    const scope = { merchant_id: link.merchant_id, mode: link.mode };
    const scopedKey = `payment-link:${sha256(JSON.stringify([link.id, parsedKey.data]))}`;
    let currentLink = link;

    try {
      return await executeIdempotently<OpenPaymentLinkResponse>({
        db,
        scope,
        key: scopedKey,
        method: "POST",
        path: `/v1/public/payment-links/${link.id}/checkout`,
        body: input,
        responseCode: 201,
        responseSchema: OpenPaymentLinkResponseSchema,
        responseEncryption,
        authorize: async (trx) => {
          const current = await lockPublicPaymentLinkBySlug(trx, parsedSlug.data);
          if (
            !current ||
            current.id !== link.id ||
            current.merchant_id !== scope.merchant_id ||
            current.mode !== scope.mode
          ) {
            throw new AppError("not_found", "Payment link not found.");
          }
          currentLink = current;
        },
        execute: async (trx) => {
          if (currentLink.currency !== "MAD") {
            throw new AppError("conflict", "Payment link currency is unavailable.");
          }
          const amount =
            currentLink.amount_minor ??
            (input.amountMinor === undefined ? undefined : BigInt(input.amountMinor));
          if (
            amount === undefined ||
            amount <= 0n ||
            amount > MAX_INT64 ||
            (currentLink.amount_minor !== null &&
              input.amountMinor !== undefined &&
              BigInt(input.amountMinor) !== amount)
          ) {
            throw new AppError(
              "validation_error",
              "Provide the amount accepted by this payment link.",
            );
          }
          const wallet = await findWalletByScope(trx, { ...scope, currency: "MAD" });
          if (wallet?.status !== "active" || wallet.payment_provider_id === null) {
            throw new AppError("conflict", "Payment link cannot accept a new checkout.");
          }
          if (!resolvePaymentLinkReturnUrls) {
            throw new AppError(
              "service_unavailable",
              "Payment-link return URLs are not configured.",
            );
          }
          const urls = await resolvePaymentLinkReturnUrls(trx, currentLink);
          const successUrl = HttpUrlSchema.safeParse(urls.successUrl);
          const cancelUrl = HttpUrlSchema.safeParse(urls.cancelUrl);
          if (!successUrl.success || !cancelUrl.success) {
            throw new AppError("service_unavailable", "Payment-link return URLs are invalid.");
          }
          const origins = await getAllowedRedirectOrigins(trx, {
            merchantId: scope.merchant_id,
            mode: scope.mode,
          });
          assertRedirectOrigins(origins, [successUrl.data, cancelUrl.data]);

          const secret = createCheckoutToken();
          const quoteInput = {
            ...scope,
            amount_minor: amount,
            tax_calculation:
              currentLink.tax_calculation === "rates" ? ("rates" as const) : ("manual" as const),
            ...(currentLink.tax_calculation === "rates"
              ? { default_tax_rate_id: currentLink.default_tax_rate_id }
              : {}),
            line_items: [{ name: currentLink.title, quantity: 1, unit_amount_minor: amount }],
          };
          const quote = await calculateCheckoutQuote(trx, quoteInput);
          const session = await createCheckoutSession(trx, {
            ...quoteInput,
            actor: { kind: "system", name: "api" },
            wallet_id: wallet.id,
            payment_link_id: currentLink.id,
            public_token_hash: secret.hash,
            amount_minor: quote.fields.amount_minor,
            currency: "MAD",
            success_url: successUrl.data,
            cancel_url: cancelUrl.data,
            ...(input.locale === undefined ? {} : { locale: input.locale }),
          });
          return { url: checkoutUrl(secret.token), expiresAt: session.expires_at.toISOString() };
        },
      });
    } catch (error) {
      throwCheckoutError(error);
    }
  }

  return { openPaymentLink };
}
