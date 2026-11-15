import { describe, expect, it } from "vitest";
import { PayoutStreamEventSchema, payoutsContract } from "../../src/index.js";
import { payout } from "../support/fixtures.js";

const largePayout = { ...payout, amountMinor: "9007199254740993" };
const snapshot = { type: "payout.snapshot", data: { payout: largePayout } };

describe("payout SSE contracts", () => {
  it("transports the payout snapshot without losing centime precision", () => {
    const event = PayoutStreamEventSchema.parse(snapshot);
    expect(event).toEqual(snapshot);
    expect(PayoutStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(snapshot);
    expect(event).toHaveProperty("data.payout.amountMinor", "9007199254740993");
  });

  it.each([
    { ...snapshot, leaseToken: "private" },
    { ...snapshot, data: { payout, providerPayload: "private" } },
    { ...snapshot, data: { payout: { ...payout, providerSecret: "private" } } },
    { ...snapshot, data: { payout: { ...payout, amountMinor: 100 } } },
    { ...snapshot, data: { payout: { ...payout, status: "invented" } } },
    { type: "payout.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "payout.stream.error", data: { code: "payout_failed" } },
    { type: "payout.progress", data: { text: "unsupported" } },
  ])("rejects private fields and unsupported event data", (event) => {
    expect(PayoutStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    const event = { type: "payout.stream.error", data: { code } };
    expect(PayoutStreamEventSchema.parse(event)).toEqual(event);
  });

  it("requires the same merchant read access for streaming as payout retrieval", () => {
    const route = payoutsContract.stream;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${payoutsContract.get.url}/stream`);
    expect(route.config.access).toEqual(payoutsContract.get.config.access);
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
    const route = payoutsContract.stream;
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
