import type { CreateCheckoutSessionBody } from "@atlas/contract";
import {
  type CheckoutSession,
  type CreatePricedCheckoutSessionInput,
  calculateCheckoutQuote,
  createCheckoutSession,
  type DatabaseTransaction,
} from "@atlas/db";
import type { MerchantActor } from "../merchants/access/index.js";
import { toTaxConfigurationInput } from "../tax-rates/index.js";
import { createCheckoutInvoiceIssuer } from "./invoices.js";
import { resolveCheckoutPrice } from "./prices.js";
import type { CheckoutServiceOptions } from "./service.js";
import { createCheckoutSubscription } from "./subscriptions.js";

export function createCheckoutCreationService(
  options: Pick<CheckoutServiceOptions, "crypto" | "enqueuePublication">,
) {
  const issueInvoice = createCheckoutInvoiceIssuer(options);

  async function create(
    trx: DatabaseTransaction,
    access: Pick<MerchantActor, "scope" | "actor">,
    input: CreateCheckoutSessionBody,
    publicTokenHash: string,
  ): Promise<CheckoutSession> {
    const common = {
      ...access.scope,
      actor: access.actor,
      wallet_id: input.walletId,
      public_token_hash: publicTokenHash,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      ...(input.locale === undefined ? {} : { locale: input.locale }),
      ...(input.expiresInSeconds === undefined
        ? {}
        : { expires_in_seconds: input.expiresInSeconds }),
    };

    if ("invoiceId" in input) {
      return createCheckoutSession(trx, { ...common, invoice_id: input.invoiceId });
    }

    if ("amountMinor" in input) {
      return createCheckoutSession(trx, {
        ...common,
        amount_minor: BigInt(input.amountMinor),
        currency: input.currency,
        ...toTaxConfigurationInput(input),
        ...(input.customerId === undefined ? {} : { customer_id: input.customerId }),
        ...(input.lineItems === undefined
          ? {}
          : {
              line_items: input.lineItems.map((item) => ({
                name: item.name,
                quantity: item.quantity,
                unit_amount_minor: BigInt(item.unitAmountMinor),
                ...(item.imageUrl === undefined ? {} : { image_url: item.imageUrl }),
                ...(item.taxRateId === undefined ? {} : { tax_rate_id: item.taxRateId }),
              })),
            }),
      });
    }

    const resolved = await resolveCheckoutPrice(trx, access.scope, input);

    if (resolved.price.pricing_type === "one_time") {
      const request: CreatePricedCheckoutSessionInput = {
        ...common,
        customer_id: input.customerId,
        amount_minor: resolved.subtotalMinor,
        currency: resolved.currency,
        ...toTaxConfigurationInput(input),
        line_items: [
          {
            name: resolved.product.name,
            quantity: resolved.quantity,
            unit_amount_minor: resolved.price.unit_amount_minor,
            image_url: resolved.product.image_url,
          },
        ],
      };
      const quote = await calculateCheckoutQuote(trx, request);
      return createCheckoutSession(trx, { ...request, amount_minor: quote.fields.amount_minor });
    }

    const subscription = await createCheckoutSubscription(trx, access, input, resolved);

    const invoice = await issueInvoice(trx, access, subscription, resolved.product.name);

    return createCheckoutSession(trx, {
      ...common,
      invoice_id: invoice.id,
    });
  }

  return { create };
}
