import { describe, expect, it } from "vitest";
import { apiContracts } from "../../src/catalogue/index.js";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
} from "../../src/common/index.js";
import { storageContract } from "../../src/storage/routes.js";

const merchantId = "00000000-0000-4000-8000-000000000001";
const fileId = "00000000-0000-4000-8000-000000000002";

describe("storage route declarations", () => {
  it("requires verified merchant sessions for every storage operation", () => {
    for (const route of Object.values(storageContract)) {
      expect(route.config.access).toMatchObject({ kind: "merchant", verifiedEmail: true });
      expect(route.config.access).not.toHaveProperty("apiKeyPermission");
      expect(route.schema.security).toEqual([{ sessionBearer: [] }, { sessionCookie: [] }]);
      expect(route.url).toMatch(/^\/v1\/merchants\/:merchantId\/storage\/files/);
    }
  });

  it.each(["create", "complete", "delete"] as const)(
    "requires writer roles and idempotency for %s",
    (operation) => {
      const route = storageContract[operation];
      expect(route.config.access.roles).toEqual(["owner", "admin", "developer"]);
      expect(route.schema.headers).toBe(AuthenticatedMutationHeadersSchema);
      expect(
        route.schema.headers.safeParse({ authorization: "Bearer synthetic-session" }).success,
      ).toBe(false);
      expect(
        route.schema.headers.safeParse({
          cookie: "session=synthetic",
          "idempotency-key": "synthetic-storage-key",
        }).success,
      ).toBe(true);
      expect(route.schema.response).toHaveProperty("409");
    },
  );

  it.each(["list", "get", "download"] as const)(
    "permits viewers to read %s without requiring a mutation key",
    (operation) => {
      const route = storageContract[operation];
      expect(route.config.access.roles).toContain("viewer");
      expect(route.method).toBe("GET");
      expect(route.schema.headers).toBe(AuthorizationHeadersSchema);
      expect(
        route.schema.headers.safeParse({ authorization: "Bearer synthetic-session" }).success,
      ).toBe(true);
    },
  );

  it("keeps body fields, query fields and route identifiers separate", () => {
    expect(storageContract.create.schema.params.parse({ merchantId })).toEqual({ merchantId });
    expect(
      storageContract.list.schema.querystring.parse({ limit: "25", purpose: "voice" }),
    ).toEqual({ limit: "25", purpose: "voice" });
    for (const route of [
      storageContract.get,
      storageContract.complete,
      storageContract.download,
      storageContract.delete,
    ]) {
      expect(route.schema.params.parse({ merchantId, fileId })).toEqual({ merchantId, fileId });
      expect(route.schema.params.safeParse({ merchantId }).success).toBe(false);
      expect(
        route.schema.params.safeParse({ merchantId, fileId, key: "documents/another-file" })
          .success,
      ).toBe(false);
    }
  });

  it("allows completion requests to identify a file without trusting client verification data", () => {
    expect(storageContract.complete.schema.body.parse({})).toEqual({});
    expect(
      storageContract.complete.schema.body.safeParse({
        sizeBytes: 1,
        status: "ready",
        etag: "synthetic-untrusted-etag",
      }).success,
    ).toBe(false);
  });

  it("retains shared authenticated error responses for each operation", () => {
    for (const route of Object.values(storageContract)) {
      for (const [status, schema] of Object.entries(authenticatedErrorResponses)) {
        expect(route.schema.response[Number(status) as keyof typeof route.schema.response]).toBe(
          schema,
        );
      }
    }
  });

  it("defines distinct HTTP method and path combinations", () => {
    const routes = Object.values(storageContract);
    expect(new Set(routes.map((route) => `${route.method} ${route.url}`)).size).toBe(routes.length);
  });

  it("uses unique operation IDs without colliding with the existing catalogue", () => {
    const routes = Object.values(storageContract);
    const identifiers = routes.map((route) => route.schema.operationId);
    expect(new Set(identifiers).size).toBe(identifiers.length);
    for (const route of routes) {
      const matches = apiContracts.filter(
        (existing) =>
          "operationId" in existing.schema &&
          existing.schema.operationId === route.schema.operationId,
      );
      expect(matches.every((existing) => existing === route)).toBe(true);
    }
  });
});
