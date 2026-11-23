import { describe, expect, it } from "vitest";
import { checkoutContract, PublicCheckoutStreamEventSchema } from "../../src/index.js";
import { id, timestamp, token } from "../support/fixtures.js";

const checkoutSession = {
  status: "open",
  merchantDisplayName: "Synthetic Shop",
  amountMinor: "9007199254740993",
  subtotalMinor: "9007199254740993",
  discountMinor: "0",
  taxMinor: "0",
  inclusiveTaxMinor: "0",
  issuerVatStatus: "exempt",
  currency: "MAD",
  locale: "fr",
  recurring: null,
  lineItems: [
    {
      name: "Synthetic item",
      quantity: 1,
      unitAmountMinor: "9007199254740993",
      imageUrl: null,
      tax: null,
    },
  ],
  expiresAt: timestamp,
  completedAt: null,
};
const snapshot = { type: "checkout.snapshot", data: { checkoutSession } };

describe("public checkout SSE contracts", () => {
  it("preserves the public quote and integer centime strings through JSON", () => {
    const event = PublicCheckoutStreamEventSchema.parse(snapshot);
    expect(event).toEqual(snapshot);
    expect(PublicCheckoutStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(
      snapshot,
    );
    expect(event).toHaveProperty("data.checkoutSession.amountMinor", "9007199254740993");
  });

  it.each(["open", "redirected", "complete", "expired", "canceled"])(
    "accepts the public %s snapshot",
    (status) => {
      const event = {
        type: "checkout.snapshot",
        data: {
          checkoutSession: {
            ...checkoutSession,
            status,
            completedAt: status === "complete" ? timestamp : null,
          },
        },
      };
      expect(PublicCheckoutStreamEventSchema.parse(event)).toEqual(event);
    },
  );

  it.each([
    ["checkoutToken", token],
    ["tokenHash", "a".repeat(64)],
    ["merchantId", id],
    ["paymentId", id],
    ["invoiceId", id],
    ["customerId", id],
    ["customerEmail", "private@example.invalid"],
    ["customerPhone", "+212600000000"],
    ["successUrl", "https://shop.example.invalid/success"],
    ["providerPayload", { secret: "synthetic-private-value" }],
  ] as const)("rejects private checkout field %s", (field, value) => {
    expect(
      PublicCheckoutStreamEventSchema.safeParse({
        ...snapshot,
        data: { checkoutSession: { ...checkoutSession, [field]: value } },
      }).success,
    ).toBe(false);
  });

  it.each([
    { ...snapshot, checkoutToken: token },
    { ...snapshot, data: { checkoutSession, checkoutToken: token } },
    { ...snapshot, data: { checkoutSession: { ...checkoutSession, amountMinor: 100 } } },
    { ...snapshot, data: { checkoutSession: { ...checkoutSession, status: "invented" } } },
    {
      type: "checkout.stream.error",
      data: { code: "stream_unavailable", message: "Private diagnostic" },
    },
    { type: "checkout.stream.error", data: { code: "provider_error" } },
    { type: "payment.snapshot", data: { checkoutSession } },
  ])("rejects unsupported envelopes and private diagnostics", (event) => {
    expect(PublicCheckoutStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    const event = { type: "checkout.stream.error", data: { code } };
    expect(PublicCheckoutStreamEventSchema.parse(event)).toEqual(event);
  });

  it("uses the checkout-token access policy and validates the token path parameter", () => {
    const route = checkoutContract.publicStream;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${checkoutContract.publicGet.url}/stream`);
    expect(route.config.access).toEqual({ kind: "checkout_token" });
    expect(route.config.access).toEqual(checkoutContract.publicGet.config.access);
    expect(route.schema.security).toEqual([]);
    expect(route.schema.params.parse({ checkoutToken: token })).toEqual({ checkoutToken: token });
    expect(route.schema.params.safeParse({}).success).toBe(false);
    for (const checkoutToken of [
      "short",
      "a".repeat(257),
      `${token}/other`,
      `${token}\r\nprivate`,
    ]) {
      expect(route.schema.params.safeParse({ checkoutToken }).success).toBe(false);
    }
    expect(route.schema.params.safeParse({ checkoutToken: token, merchantId: id }).success).toBe(
      false,
    );
  });

  it("declares SSE success while keeping initial authentication and availability errors as JSON", () => {
    const route = checkoutContract.publicStream;
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.response[200].parse("wire frame")).toBe("wire frame");
    expect(route.schema.response[200].safeParse(snapshot.data).success).toBe(false);
    expect(
      route.schema.response[401].parse({
        error: { code: "unauthorized", message: "Checkout authentication failed." },
      }),
    ).toHaveProperty("error.code", "unauthorized");
    expect(
      route.schema.response[503].parse({
        error: { code: "service_unavailable", message: "Temporarily unavailable." },
      }),
    ).toHaveProperty("error.code", "service_unavailable");
  });

  it("preserves the existing public JSON read and token-authorized payment routes", () => {
    expect(checkoutContract.publicGet.schema.response[200].parse(snapshot.data)).toEqual(
      snapshot.data,
    );
    expect(checkoutContract.publicGet.schema.response[200].safeParse("wire frame").success).toBe(
      false,
    );
    expect(checkoutContract.pay.method).toBe("POST");
    expect(checkoutContract.pay.url).toBe(`${checkoutContract.publicGet.url}/pay`);
    expect(checkoutContract.pay.config.access).toEqual({ kind: "checkout_token" });
  });
});
