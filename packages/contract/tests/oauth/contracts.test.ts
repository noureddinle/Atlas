import { describe, expect, it } from "vitest";
import {
  DecideOauthAuthorizationBodySchema,
  mcpContract,
  OauthAuthorizationQuerySchema,
  OauthAuthorizationRequestSchema,
  OauthAuthorizationResponseSchema,
  OauthTokenBodySchema,
  oauthContract,
} from "../../src/index.js";

const clientId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const request = {
  response_type: "code",
  client_id: clientId,
  redirect_uri: "http://127.0.0.1:51234/callback",
  code_challenge: "a".repeat(43),
  code_challenge_method: "S256",
  resource: "https://api.example.test/mcp",
};
const exchange = {
  grant_type: "authorization_code",
  client_id: clientId,
  code: "c".repeat(43),
  code_verifier: "v".repeat(43),
};
const accepts = (schema: { safeParse(value: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

describe("authorization requests", () => {
  it("accepts a PKCE request and drops unknown parameters", () => {
    const parsed = OauthAuthorizationRequestSchema.parse({ ...request, prompt: "consent" });
    expect(parsed).toEqual(request);
  });

  it.each([
    ["plain PKCE", { code_challenge_method: "plain" }],
    ["missing PKCE", { code_challenge: undefined }],
    ["missing resource", { resource: undefined }],
    ["the implicit flow", { response_type: "token" }],
    ["a script redirect", { redirect_uri: "javascript:alert(1)" }],
    ["a malformed scope", { scope: "accounts:read  " }],
    ["a repeated parameter", { state: ["one", "two"] }],
  ])("rejects %s", (_name, change) => {
    expect(accepts(OauthAuthorizationRequestSchema, { ...request, ...change })).toBe(false);
  });

  it("lets the service report an error when the client and redirect are readable", () => {
    const query = { ...request, code_challenge_method: "plain" };
    expect(OauthAuthorizationQuerySchema.parse(query)).toEqual(query);
    expect(accepts(OauthAuthorizationQuerySchema, { ...query, client_id: "unknown" })).toBe(false);
  });

  it("requires a merchant to approve, but not to deny", () => {
    const schema = DecideOauthAuthorizationBodySchema;
    expect(accepts(schema, { decision: "approve", merchantId, request })).toBe(true);
    expect(accepts(schema, { decision: "approve", request })).toBe(false);
    expect(accepts(schema, { decision: "deny", request })).toBe(true);
  });

  it("returns a loopback redirect to the consent page", () => {
    const redirectUrl = "http://127.0.0.1:51234/callback?error=invalid_request";
    const response = { outcome: "redirect", redirectUrl };
    expect(OauthAuthorizationResponseSchema.parse(response)).toEqual(response);
  });
});

describe("token requests", () => {
  it("accepts both grants and drops unknown parameters", () => {
    const refresh = {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: "r".repeat(43),
    };
    expect(OauthTokenBodySchema.parse({ ...exchange, audience: "ignored" })).toEqual(exchange);
    expect(OauthTokenBodySchema.parse(refresh)).toEqual(refresh);
  });

  it.each([
    ["a missing verifier", { code_verifier: undefined }],
    ["a short verifier", { code_verifier: "v".repeat(42) }],
    ["another grant type", { grant_type: "password" }],
    ["a repeated code", { code: [exchange.code, exchange.code] }],
  ])("rejects %s", (_name, change) => {
    expect(accepts(OauthTokenBodySchema, { ...exchange, ...change })).toBe(false);
  });
});

it("requires a verified session only for consent", () => {
  const access = Object.entries({ ...oauthContract, mcpMetadata: mcpContract.metadata }).map(
    ([name, route]) => [name, route.config.access.kind],
  );
  expect(Object.fromEntries(access)).toEqual({
    metadata: "public",
    authorization: "session",
    decide: "session",
    token: "public",
    revoke: "public",
    mcpMetadata: "public",
  });
});
