import { describe, expect, it } from "vitest";
import { buildRedirectUrl, isRegisteredRedirect } from "../../../src/modules/oauth/redirects.js";

const registered = [
  "https://client.example/callback",
  "http://client.example/callback",
  "http://127.0.0.1/callback",
];

describe("registered redirects", () => {
  it.each([
    "https://client.example/callback",
    "http://127.0.0.1/callback",
    "http://127.0.0.1:51234/callback",
  ])("accepts %s", (uri) => {
    expect(isRegisteredRedirect(registered, uri)).toBe(true);
  });

  it.each([
    "https://client.example:8443/callback",
    "http://client.example:8080/callback",
    "https://client.example/callback/",
    "https://client.example/callback?next=1",
    "https://evil.example/callback",
    "http://localhost:51234/callback",
    "http://127.0.0.1:51234/other",
    "http://127.0.0.1:51234/callback#token",
    "http://127.0.0.1:51234/callback\n",
    "http://127.0.0.1:51234@evil.example/callback",
    "http://127.0.0.1.evil.example/callback",
  ])("refuses %j", (uri) => {
    expect(isRegisteredRedirect(registered, uri)).toBe(false);
  });
});

it("keeps the client's own query and skips missing values", () => {
  const url = buildRedirectUrl("https://client.example/cb?tenant=a", {
    code: "a b&c",
    state: undefined,
  });
  expect(url).toBe("https://client.example/cb?tenant=a&code=a+b%26c");
});
