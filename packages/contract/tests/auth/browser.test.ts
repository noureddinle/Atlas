import { describe, expect, it } from "vitest";
import {
  AuthorizationHeadersSchema,
  authContract,
  BrowserLoginResponseSchema,
  BrowserSessionResponseSchema,
} from "../../src/index.js";
import { session, token, user } from "../support/fixtures.js";

const snapshot = { user, session, csrfToken: "c".repeat(43) };
describe("browser session contracts", () => {
  it("returns user/session and CSRF proof without exposing the session credential", () => {
    expect(BrowserSessionResponseSchema.parse(snapshot)).toEqual(snapshot);
    expect(BrowserSessionResponseSchema.safeParse({ ...snapshot, token }).success).toBe(false);
    expect(
      BrowserSessionResponseSchema.safeParse({ ...snapshot, tokenType: "Bearer" }).success,
    ).toBe(false);
    expect(
      BrowserSessionResponseSchema.safeParse({ ...snapshot, csrfToken: "invalid" }).success,
    ).toBe(false);
  });
  it("keeps the legacy bearer login contract and adds explicit browser endpoints", () => {
    expect(authContract.login.url).toBe("/v1/auth/login");
    expect(
      authContract.login.schema.response[200].parse({ user, session, token, tokenType: "Bearer" }),
    ).toHaveProperty("token", token);
    expect(authContract.browserLogin.url).toBe("/v1/auth/browser/login");
    expect(authContract.browserSession.config.access.kind).toBe("session");
    expect(authContract.browserSession.schema.security).toEqual([{ sessionCookie: [] }]);
    expect(BrowserLoginResponseSchema.parse(snapshot)).toEqual(snapshot);
  });
  it("allows cookie headers while still rejecting absent credentials and malformed bearer values", () => {
    expect(
      AuthorizationHeadersSchema.safeParse({ cookie: `software_session=${token}` }).success,
    ).toBe(true);
    expect(AuthorizationHeadersSchema.safeParse({ authorization: `Bearer ${token}` }).success).toBe(
      true,
    );
    expect(AuthorizationHeadersSchema.safeParse({}).success).toBe(false);
    expect(
      AuthorizationHeadersSchema.safeParse({
        authorization: "Basic invalid",
        cookie: `software_session=${token}`,
      }).success,
    ).toBe(false);
  });
});
