import { describe, expect, it } from "vitest";
import { InvoiceStreamEventSchema, invoicesContract } from "../../src/index.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-16T00:00:00.000Z";
const invoice = {
  id,
  merchantId: id,
  mode: "test",
  customerId: id,
  currency: "MAD",
  number: "INV-1",
  status: "open",
  subtotalMinor: "9007199254740993",
  discountMinor: "0",
  taxMinor: "0",
  totalMinor: "9007199254740993",
  taxCalculation: "manual",
  defaultTaxRateId: null,
  issuerVatStatus: null,
  inclusiveTaxMinor: "0",
  periodStart: null,
  periodEnd: null,
  dueAt: null,
  issuedAt: at,
  paidAt: null,
  voidedAt: null,
  subscriptionId: null,
  subscriptionPriceId: null,
  subscriptionQuantity: null,
  metadata: {},
  createdAt: at,
  updatedAt: at,
};
const balance = {
  totalMinor: invoice.totalMinor,
  capturedMinor: "400",
  remainingMinor: "9007199254740593",
  overpaidMinor: "0",
};
const event = { type: "invoice.snapshot", data: { invoice, balance } };

describe("invoice SSE contracts", () => {
  it("round-trips exact invoice and partial capture amounts", () => {
    expect(InvoiceStreamEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(event);
    expect(InvoiceStreamEventSchema.parse(event)).toHaveProperty(
      "data.invoice.totalMinor",
      "9007199254740993",
    );
  });

  it.each([
    { ...event, leaseToken: "private" },
    { ...event, data: { invoice, balance, providerPayload: "private" } },
    { ...event, data: { invoice: { ...invoice, billingDetails: { issuer: "private" } }, balance } },
    { ...event, data: { invoice: { ...invoice, billingDetailsEncrypted: "private" }, balance } },
    { ...event, data: { invoice: { ...invoice, totalMinor: 100 }, balance } },
    { ...event, data: { invoice, balance: { ...balance, capturedMinor: 400 } } },
    { ...event, data: { invoice, balance: { ...balance, totalMinor: "100" } } },
    { ...event, data: { invoice: { ...invoice, status: "invented" }, balance } },
    { type: "invoice.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "invoice.stream.error", data: { code: "invoice_paid" } },
  ])("rejects private fields, numeric money and inconsistent totals: %j", (input) => {
    expect(InvoiceStreamEventSchema.safeParse(input).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts safe stream error %s", (code) => {
    const input = { type: "invoice.stream.error", data: { code } };
    expect(InvoiceStreamEventSchema.parse(input)).toEqual(input);
  });

  it("uses the existing invoice read policy and documents SSE success", () => {
    const route = invoicesContract.stream;
    expect(route.url).toBe(`${invoicesContract.get.url}/stream`);
    expect(route.config.access).toEqual(invoicesContract.get.config.access);
    expect(route.schema.security).toEqual([
      { sessionBearer: [] },
      { sessionCookie: [] },
      { merchantApiKey: [] },
    ]);
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.response[200].parse("wire frame")).toBe("wire frame");
    expect(route.schema.response[200].safeParse(event).success).toBe(false);
    expect(route.schema.headers.safeParse({}).success).toBe(false);
  });
});
