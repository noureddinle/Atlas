import { describe, expect, it } from "vitest";
import { RefundStreamEventSchema, refundsContract } from "../../src/index.js";
import { refund } from "../support/fixtures.js";

const largeRefund = { ...refund, amountMinor: "9007199254740993" };
const snapshot = { type: "refund.snapshot", data: { refund: largeRefund } };

describe("refund SSE contracts", () => {
  it("transports the refund snapshot without losing centime precision", () => {
    const event = RefundStreamEventSchema.parse(snapshot);
    expect(event).toEqual(snapshot);
    expect(RefundStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(snapshot);
    expect(event).toHaveProperty("data.refund.amountMinor", "9007199254740993");
  });

  it.each([
    { ...snapshot, leaseToken: "private" },
    { ...snapshot, data: { refund, providerPayload: "private" } },
    { ...snapshot, data: { refund: { ...refund, providerSecret: "private" } } },
    { ...snapshot, data: { refund: { ...refund, amountMinor: 100 } } },
    { ...snapshot, data: { refund: { ...refund, status: "invented" } } },
    { type: "refund.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "refund.stream.error", data: { code: "refund_failed" } },
    { type: "refund.progress", data: { text: "unsupported" } },
  ])("rejects private fields and unsupported event data", (event) => {
    expect(RefundStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    const event = { type: "refund.stream.error", data: { code } };
    expect(RefundStreamEventSchema.parse(event)).toEqual(event);
  });

  it("requires the same merchant read access for streaming as refund retrieval", () => {
    const route = refundsContract.stream;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${refundsContract.get.url}/stream`);
    expect(route.config.access).toEqual(refundsContract.get.config.access);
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
    const route = refundsContract.stream;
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
});
