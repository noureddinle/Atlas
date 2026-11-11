import { expect, it } from "vitest";
import { z } from "zod";
import { apiContracts, featureContracts } from "../../src/catalogue/index.js";
import { IdempotencyKeySchema } from "../../src/common/headers.js";

it("declares unique HTTP routes and operation ids", () => {
  const paths = apiContracts.map((route) => `${route.method} ${route.url}`);
  expect(new Set(paths).size).toBe(paths.length);
  const ids = Object.values(featureContracts).flatMap((group) =>
    Object.values(group).map((route) => route.schema.operationId),
  );
  expect(new Set(ids).size).toBe(ids.length);
  expect(Object.keys(featureContracts)).toEqual(
    expect.arrayContaining([
      "auth",
      "invitations",
      "wallets",
      "payments",
      "refunds",
      "payouts",
      "checkout",
      "webhooks",
      "assistant",
      "voice",
    ]),
  );
});

it("requires every path parameter and serializable request/response schemas", () => {
  for (const group of Object.values(featureContracts))
    for (const route of Object.values(group)) {
      const names = [...route.url.matchAll(/:([A-Za-z]+)/g)].map((match) => match[1]);
      const params = route.schema.params
        ? z.toJSONSchema(route.schema.params, { io: "input" })
        : undefined;
      if (names.length) expect(params?.required).toEqual(expect.arrayContaining(names));
      for (const schema of [
        route.schema.body,
        route.schema.params,
        route.schema.querystring,
        route.schema.headers,
      ]) {
        if (schema) expect(() => z.toJSONSchema(schema, { io: "input" })).not.toThrow();
      }
      for (const schema of Object.values(route.schema.response))
        expect(() => z.toJSONSchema(schema)).not.toThrow();
    }
});

it("declares authentication and required idempotency on money mutations", () => {
  for (const feature of ["payments", "refunds", "payouts", "checkout"]) {
    for (const route of Object.values(featureContracts[feature] ?? {})) {
      if (route.config.access.kind === "merchant") {
        const params = z.toJSONSchema(route.schema.params ?? z.never(), { io: "input" });
        expect(params.required).toEqual(expect.arrayContaining(["merchantId", "mode"]));
        expect(route.schema.security).toContainEqual({ sessionBearer: [] });
      }
      if (route.method !== "GET") {
        const headers = z.toJSONSchema(route.schema.headers ?? z.never(), { io: "input" });
        expect(headers.required).toContain("idempotency-key");
        expect(IdempotencyKeySchema.safeParse("synthetic-idempotency-key").success).toBe(true);
      }
    }
  }
});

it("keeps ledger writes, wallet controls and paymentProvider confirmations outside the public surface", () => {
  for (const feature of ["ledger", "wallets", "settlements"]) {
    expect(
      Object.values(featureContracts[feature] ?? {}).every((route) => route.method === "GET"),
    ).toBe(true);
  }
  expect(
    apiContracts.some((route) =>
      /\/(?:approve|capture|settle|mark-paid|confirm-paid|post|reverse)$/.test(route.url),
    ),
  ).toBe(false);
});
