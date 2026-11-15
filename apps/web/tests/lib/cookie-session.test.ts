import { authContract, productsContract } from "@software/contract";
import { describe, expect, it } from "vitest";
import { getBrowserSession, login } from "../../src/api/auth.js";
import { createApiClient } from "../../src/api/client.js";
import { createSessionStore } from "../../src/lib/session.js";
import { restoreBrowserSession } from "../../src/lib/session-restore.js";
import { browserAuthentication, ids, page } from "../support/fixtures.js";
import { createFakeFetch, Deferred, json } from "../support/http.js";

const proof = "c".repeat(43);
const target = { merchantId: ids.merchantA, mode: "test" } as const;
function setup() {
  const sessions = createSessionStore();
  sessions.establish({ sessionId: ids.sessionOne, csrfToken: proof });
  return sessions;
}

describe("cookie session credentials", () => {
  it("pins session material even when the caller later mutates its input", () => {
    const material = { sessionId: ids.sessionOne, csrfToken: proof };
    const sessions = createSessionStore();
    sessions.establish(material);
    material.csrfToken = "z".repeat(43);
    expect(sessions.end(ids.sessionOne, "logout")?.cookieSession?.()).toEqual({
      sessionId: ids.sessionOne,
      csrfToken: proof,
    });
  });
  it("exposes no bearer credential or proof through serialized metadata", () => {
    const sessions = setup();
    const credential = sessions.credentialFor(ids.sessionOne);
    expect(credential.authorization()).toBeUndefined();
    expect(credential.cookieSession?.()).toEqual({ sessionId: ids.sessionOne, csrfToken: proof });
    expect(JSON.stringify([credential, sessions.getSnapshot()])).not.toContain(proof);
  });

  it("includes cookies and expected session ID for reads and adds CSRF only for writes", async () => {
    const sessions = setup();
    const { fetch, requests } = createFakeFetch((request) =>
      request.url.pathname.endsWith("logout") ? json(202, { accepted: true }) : json(200, page([])),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const auth = sessions.credentialFor(ids.sessionOne);
    await client.request(productsContract.list, { auth, params: target });
    await client.request(authContract.logout, { auth, body: {} });
    for (const request of requests) {
      expect(request.init.credentials).toBe("include");
      expect(request.headers.get("x-session-id")).toBe(ids.sessionOne);
      expect(request.headers.has("authorization")).toBe(false);
      expect(request.headers.has("cookie")).toBe(false);
    }
    expect(requests[0]?.headers.has("x-csrf-token")).toBe(false);
    expect(requests[1]?.headers.get("x-csrf-token")).toBe(proof);
  });

  it("bootstraps from the ambient cookie without manufacturing a session binding", async () => {
    const { fetch, requests } = createFakeFetch(() =>
      json(200, browserAuthentication(ids.sessionOne, proof)),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    await getBrowserSession(client);
    expect(requests[0]?.url.pathname).toBe("/v1/auth/browser/session");
    expect(requests[0]?.init.credentials).toBe("include");
    expect(requests[0]?.headers.has("x-session-id")).toBe(false);
    expect(requests[0]?.headers.has("authorization")).toBe(false);
  });

  it("serializes logout completion before a subsequent browser login", async () => {
    const pending = new Deferred<Response>();
    const sessions = setup();
    const { fetch, requests } = createFakeFetch((request) =>
      request.url.pathname.endsWith("logout")
        ? pending.promise
        : json(200, browserAuthentication(ids.sessionTwo)),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const credential = sessions.end(ids.sessionOne, "logout");
    if (!credential) throw new Error("Missing fixture session");
    const logout = client.request(authContract.logout, {
      auth: credential,
      body: {},
    });
    const nextLogin = login(client, { email: "merchant@example.test", password: "synthetic" });
    await Promise.resolve();
    expect(requests.map((request) => request.url.pathname)).toEqual(["/v1/auth/logout"]);
    pending.resolve(json(202, { accepted: true }));
    await logout;
    await nextLogin;
    expect(requests.map((request) => request.url.pathname)).toEqual([
      "/v1/auth/logout",
      "/v1/auth/browser/login",
    ]);
  });
});

describe("browser session restoration", () => {
  it("restores metadata after a reload without returning a bearer token", async () => {
    const { fetch } = createFakeFetch(() =>
      json(200, browserAuthentication(ids.sessionOne, proof)),
    );
    const sessions = createSessionStore();
    await restoreBrowserSession(
      createApiClient({ baseUrl: "https://api.test", fetch }),
      sessions,
      new AbortController().signal,
    );
    expect(sessions.getSnapshot()).toEqual({ status: "authenticated", sessionId: ids.sessionOne });
    expect(sessions.credentialFor(ids.sessionOne).authorization()).toBeUndefined();
  });

  it.each(["login", "logout", "abort"] as const)(
    "does not let a slow bootstrap overwrite %s",
    async (action) => {
      const pending = new Deferred<Response>();
      const { fetch } = createFakeFetch(() => pending.promise, { ignoreAbort: true });
      const sessions = createSessionStore();
      const controller = new AbortController();
      const restoring = restoreBrowserSession(
        createApiClient({ baseUrl: "https://api.test", fetch }),
        sessions,
        controller.signal,
      ).catch(() => undefined);
      if (action === "login") sessions.establish({ sessionId: ids.sessionTwo, csrfToken: proof });
      if (action === "logout") sessions.cancelRestore();
      if (action === "abort") controller.abort();
      pending.resolve(json(200, browserAuthentication(ids.sessionOne, proof)));
      await restoring;
      expect(sessions.getSnapshot().sessionId).toBe(action === "login" ? ids.sessionTwo : null);
    },
  );
});
