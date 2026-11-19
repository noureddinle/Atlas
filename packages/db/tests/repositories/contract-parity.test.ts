import {
  ApiKeyPermissionSchema,
  CreateCheckoutSessionBodySchema,
  EventTypeSchema,
  PayCheckoutBodySchema,
  PaymentLinkSlugSchema,
  PaymentLinkTitleSchema,
  WebhookSubscriptionSchema,
} from "@atlas/contract";
import { expect, it } from "vitest";
import {
  apiKeyPermissions,
  assertApiKeyPermissions,
} from "../../src/repositories/api-keys/validation.js";
import { assertCreateCheckoutInput } from "../../src/repositories/checkout/validation.js";
import { isOutboxEventType, outboxEventTypes } from "../../src/repositories/outbox/event-types.js";
import {
  assertPaymentLinkSlug,
  assertPaymentLinkTitle,
} from "../../src/repositories/payment-links/validation.js";
import { assertWebhookEventTypes } from "../../src/repositories/webhooks/validation.js";

const id = "11111111-1111-4111-8111-111111111111";

it("accepts the entire public event catalogue as outbox types and webhook subscriptions", () => {
  expect([...EventTypeSchema.options]).toEqual([...outboxEventTypes]);
  for (const type of EventTypeSchema.options) {
    expect(isOutboxEventType(type)).toBe(true);
    expect(() => assertWebhookEventTypes(WebhookSubscriptionSchema.parse([type]))).not.toThrow();
  }
  expect(() => assertWebhookEventTypes(WebhookSubscriptionSchema.parse(["*"]))).not.toThrow();
  expect(() =>
    assertWebhookEventTypes(WebhookSubscriptionSchema.parse([...outboxEventTypes])),
  ).not.toThrow();
  for (const values of [
    ["*", "payment.created"],
    ["payment.created", "payment.created"],
    ["checkout_session.completed"],
    [],
  ]) {
    expect(WebhookSubscriptionSchema.safeParse(values).success).toBe(false);
    expect(() => assertWebhookEventTypes(values as never)).toThrow();
  }
});

it.each([1, 50, 100])(
  "accepts API checkout limits with %i line items, HTTP redirects and customer boundaries",
  (count) => {
    const body = CreateCheckoutSessionBodySchema.parse({
      walletId: id,
      amountMinor: String(count),
      currency: "MAD",
      expiresInSeconds: 300,
      successUrl: "http://localhost:3000/success",
      cancelUrl: "https://example.com/cancel",
      lineItems: Array.from({ length: count }, () => ({
        name: "Item",
        quantity: 1,
        unitAmountMinor: "1",
      })),
    });
    const customer = PayCheckoutBodySchema.parse({
      customerName: "n".repeat(200),
      customerPhone: "+1234567",
    });
    if ("invoiceId" in body) throw new Error("Expected a standalone checkout fixture");
    expect(() =>
      assertCreateCheckoutInput({
        merchant_id: id,
        wallet_id: body.walletId,
        mode: "test",
        actor: { kind: "system", name: "api" },
        public_token_hash: "a".repeat(64),
        amount_minor: BigInt(body.amountMinor),
        currency: body.currency,
        expires_in_seconds: body.expiresInSeconds ?? 300,
        success_url: body.successUrl,
        cancel_url: body.cancelUrl,
        customer: { name: customer.customerName ?? "", phone: customer.customerPhone ?? "" },
        line_items: (body.lineItems ?? []).map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unit_amount_minor: BigInt(item.unitAmountMinor),
        })),
      }),
    ).not.toThrow();
  },
);

it.each([8, 15, 16, 64, 65, 128, 129])("agrees on payment-link slug length %i", (length) => {
  const slug = "s".repeat(length);
  if (PaymentLinkSlugSchema.safeParse(slug).success)
    expect(() => assertPaymentLinkSlug(slug)).not.toThrow();
  else expect(() => assertPaymentLinkSlug(slug)).toThrow();
});

it.each([120, 121, 200, 201])("agrees on payment-link title length %i", (length) => {
  const title = "t".repeat(length);
  if (PaymentLinkTitleSchema.safeParse(title).success)
    expect(() => assertPaymentLinkTitle(title)).not.toThrow();
  else expect(() => assertPaymentLinkTitle(title)).toThrow();
});

it("keeps repository API-key permission validation aligned with the public catalogue", () => {
  expect(new Set(apiKeyPermissions)).toEqual(new Set(ApiKeyPermissionSchema.options));
  expect(() => assertApiKeyPermissions([...ApiKeyPermissionSchema.options])).not.toThrow();
  for (const permissions of [[], ["admin:*"], ["invoices:read", "invoices:read"]]) {
    expect(() => assertApiKeyPermissions(permissions as never)).toThrow();
  }
});
