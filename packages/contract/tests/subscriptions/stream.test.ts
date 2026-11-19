import { describe, expect, it } from "vitest";
import { SubscriptionStreamEventSchema, subscriptionsContract } from "../../src/index.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-16T00:00:00.000Z";
const subscription = {
  id,
  merchantId: id,
  mode: "test",
  customerId: id,
  priceId: id,
  currency: "MAD",
  quantity: 1,
  status: "pending",
  taxCalculation: "manual",
  defaultTaxRateId: null,
  billingAnchorAt: at,
  currentPeriodStart: at,
  currentPeriodEnd: "2026-12-16T00:00:00.000Z",
  nextInvoiceAt: at,
  cancelAtPeriodEnd: false,
  canceledAt: null,
  metadata: {},
  createdAt: at,
  updatedAt: at,
};
const event = { type: "subscription.snapshot", data: { subscription } };

describe("subscription SSE contracts", () => {
  it("round-trips the existing subscription response", () => {
    expect(SubscriptionStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(event);
  });
  it.each([
    { ...event, leaseToken: "private" },
    { ...event, data: { subscription, providerPayload: "private" } },
    { ...event, data: { subscription: { ...subscription, billingDetails: "private" } } },
    { ...event, data: { subscription: { ...subscription, status: "invented" } } },
    { ...event, data: { subscription: { ...subscription, mode: "production" } } },
    { ...event, data: { subscription: { ...subscription, currentPeriodEnd: at } } },
    { ...event, data: { subscription: { ...subscription, status: "canceled" } } },
    { ...event, data: { subscription: { ...subscription, status: "paused" } } },
    { type: "subscription.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "subscription.stream.error", data: { code: "payment_failed" } },
  ])("rejects private fields and invalid schedules: %j", (input) => {
    expect(SubscriptionStreamEventSchema.safeParse(input).success).toBe(false);
  });
  it.each(["access_denied", "stream_unavailable"])("accepts safe stream error %s", (code) => {
    const input = { type: "subscription.stream.error", data: { code } };
    expect(SubscriptionStreamEventSchema.parse(input)).toEqual(input);
  });
  it("uses existing subscription read access and declares SSE success", () => {
    const route = subscriptionsContract.stream;
    expect(route.url).toBe(`${subscriptionsContract.get.url}/stream`);
    expect(route.config.access).toEqual(subscriptionsContract.get.config.access);
    expect(route.schema.security).toEqual([
      { sessionBearer: [] },
      { sessionCookie: [] },
      { merchantApiKey: [] },
    ]);
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.response[200].parse("wire frame")).toBe("wire frame");
    expect(route.schema.response[200].safeParse(event).success).toBe(false);
    expect(route.schema.headers.safeParse({}).success).toBe(false);
    expect(route.schema.headers.safeParse({ cookie: "session=synthetic" }).success).toBe(true);
    expect(
      route.schema.response[401].parse({
        error: { code: "unauthorized", message: "Authentication failed." },
      }),
    ).toHaveProperty("error.code", "unauthorized");
    expect(subscriptionsContract.get.schema.response[200].parse(event.data)).toEqual(event.data);
  });
});
