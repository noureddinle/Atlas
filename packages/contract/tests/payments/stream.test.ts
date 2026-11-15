import { describe, expect, it } from "vitest";
import { PaymentStreamEventSchema, paymentsContract } from "../../src/index.js";
import { payment } from "../support/fixtures.js";

const snapshot = { type: "payment.snapshot", data: { payment } };

describe("payment SSE contracts", () => {
  it("transports the payment snapshot without losing centime precision", () => {
    const event = PaymentStreamEventSchema.parse(snapshot);
    expect(event).toEqual(snapshot);
    expect(PaymentStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(snapshot);
    expect(event).toHaveProperty("data.payment.amountMinor", "9007199254740993");
  });

  it.each([
    { ...snapshot, leaseToken: "private" },
    { ...snapshot, data: { payment, providerPayload: "private" } },
    { ...snapshot, data: { payment: { ...payment, providerSecret: "private" } } },
    { ...snapshot, data: { payment: { ...payment, amountMinor: 100 } } },
    { ...snapshot, data: { payment: { ...payment, status: "invented" } } },
    { type: "payment.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "payment.stream.error", data: { code: "payment_failed" } },
    { type: "payment.progress", data: { text: "unsupported" } },
  ])("rejects private fields and unsupported event data", (event) => {
    expect(PaymentStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    const event = { type: "payment.stream.error", data: { code } };
    expect(PaymentStreamEventSchema.parse(event)).toEqual(event);
  });

  it("requires the same merchant read access for streaming as payment retrieval", () => {
    const route = paymentsContract.stream;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${paymentsContract.get.url}/stream`);
    expect(route.config.access).toEqual(paymentsContract.get.config.access);
    expect(route.schema.security).toEqual([
      { sessionBearer: [] },
      { sessionCookie: [] },
      { merchantApiKey: [] },
    ]);
    expect(route.schema.headers.safeParse({}).success).toBe(false);
    expect(route.schema.headers.safeParse({ authorization: "Basic synthetic" }).success).toBe(
      false,
    );
    expect(
      route.schema.headers.safeParse({ authorization: "Bearer synthetic-session-token" }).success,
    ).toBe(true);
  });

  it("declares SSE success while retaining JSON authentication and availability errors", () => {
    const route = paymentsContract.stream;
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.response[200].parse("wire frame")).toBe("wire frame");
    expect(route.schema.response[200].safeParse(snapshot).success).toBe(false);
    expect(
      route.schema.response[401].parse({
        error: { code: "unauthorized", message: "Authentication failed." },
      }),
    ).toHaveProperty("error.code", "unauthorized");
    expect(
      route.schema.response[503].parse({
        error: { code: "service_unavailable", message: "Temporarily unavailable." },
      }),
    ).toHaveProperty("error.code", "service_unavailable");
  });

  it("preserves the paginated JSON payment history endpoint", () => {
    const route = paymentsContract.events;
    expect(route.url).toBe(`${paymentsContract.get.url}/events`);
    expect(route.schema.querystring.parse({ limit: "10", cursor: "1" })).toEqual({
      limit: "10",
      cursor: "1",
    });
    const history = { items: [], nextCursor: null };
    expect(route.schema.response[200].parse(history)).toEqual(history);
    expect(route.schema.response[200].safeParse("wire frame").success).toBe(false);
  });
});
