import { type ClientRequest, get, type IncomingMessage } from "node:http";
import { type ConcurrencyLimiter, MemoryConcurrencyLimiter, sleep } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSseAdmission, sendSseEvents } from "../../../src/http/sse/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { apiErrorHandler } from "../../../src/plugins/index.js";

const apps: FastifyInstance[] = [];
const clients: ClientRequest[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) client.destroy();
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const snapshot = { type: "fixture.snapshot", data: { value: "synthetic" } };
const failure = { type: "fixture.error", data: { code: "stream_unavailable" } };
type FixtureEvent = typeof snapshot | typeof failure;
function auth(id = "session-one"): AuthContext {
  return {
    principal: { kind: "session", session: { id } },
    merchant: { merchantId: "merchant-one", mode: "test" },
  } as AuthContext;
}

async function setup(options: { maxDurationMs?: number; limiter?: ConcurrencyLimiter } = {}) {
  const gate = createSseAdmission({
    limiter: options.limiter ?? new MemoryConcurrencyLimiter({ leaseTtlMs: 75_000 }),
    keySecret: Buffer.alloc(32, 7),
    maxDurationMs: options.maxDurationMs ?? 2000,
    maxPerMerchant: 2,
    maxPerCredential: 1,
    maxPerCheckout: 1,
    maxPerIp: 2,
  });
  const app = Fastify({ logger: false });
  apps.push(app);
  app.decorate("sse", gate);
  app.decorateRequest("auth", null);
  app.setErrorHandler(apiErrorHandler);
  app.addHook("preClose", async () => gate.stop());
  app.addHook("onClose", async () => gate.close());
  app.addHook("preHandler", async (request, reply) => {
    // These fixtures stand in for a principal already checked by authentication.
    request.auth = auth(String(request.headers["x-test-session"] ?? "session-one"));
    reply.header("Cache-Control", "no-store");
  });
  const settled = vi.fn();
  const sourceClosed = vi.fn();
  const open = vi.fn(async (signal: AbortSignal, path: string) => {
    if (path === "/fail") throw new AppError("not_found", "Synthetic missing resource");
    if (path === "/preflight") await sleep(120_000, signal);
    return (async function* () {
      try {
        yield snapshot;
        if (path === "/broken") throw new Error("private-stream-diagnostic");
        if (path !== "/once") await sleep(120_000, signal);
      } finally {
        sourceClosed();
      }
    })();
  });
  for (const path of ["/events", "/once", "/fail", "/broken", "/preflight"]) {
    app.get(path, async (request, reply) => {
      try {
        await sendSseEvents<FixtureEvent>(request, reply, {
          open: (signal) => open(signal, path),
          failure,
        });
      } finally {
        settled();
      }
    });
  }
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  return { app, gate, origin, open, sourceClosed, settled };
}

async function openConnection(origin: string, session = "session-one") {
  let client: ClientRequest | undefined;
  const first = await new Promise<{ response: IncomingMessage; closed: Promise<void> }>(
    (resolve, reject) => {
      client = get(
        `${origin}/events`,
        { agent: false, headers: { "x-test-session": session } },
        (response) => {
          response.on("error", () => {});
          const closed = new Promise<void>((done) => response.once("close", done));
          response.once("data", () => resolve({ response, closed }));
        },
      );
      clients.push(client);
      client.on("error", reject);
      client.setTimeout(2000, () => client?.destroy(new Error("Fixture stream timed out")));
    },
  );
  if (!client) throw new Error("Missing stream client");
  expect(first.response.statusCode).toBe(200);
  return { ...first, client };
}

describe("SSE transport admission lifecycle", () => {
  it("returns JSON 429 before opening another source and does not pin a merchant slot", async () => {
    const f = await setup();
    await openConnection(f.origin);
    const denied = await f.app.inject("/once");
    expect(denied.statusCode).toBe(429);
    expect(denied.headers["content-type"]).toContain("application/json");
    expect(denied.headers["cache-control"]).toBe("no-store");
    expect(Number(denied.headers["retry-after"])).toBeGreaterThan(0);
    expect(denied.body).not.toContain("event:");
    expect(f.open).toHaveBeenCalledTimes(1);
    expect(
      (await f.app.inject({ url: "/once", headers: { "x-test-session": "session-two" } }))
        .statusCode,
    ).toBe(200);
  });

  it("releases capacity after client disconnect", async () => {
    const f = await setup();
    const stream = await openConnection(f.origin);
    stream.client.destroy();
    await vi.waitFor(() => expect(f.settled).toHaveBeenCalledTimes(1));
    expect(f.sourceClosed).toHaveBeenCalledTimes(1);
    expect((await f.app.inject("/once")).statusCode).toBe(200);
  });

  it("preserves initial JSON failures and releases the acquired lease", async () => {
    const f = await setup();
    const missing = await f.app.inject("/fail");
    expect(missing.statusCode).toBe(404);
    expect(missing.headers["content-type"]).toContain("application/json");
    expect((await f.app.inject("/once")).statusCode).toBe(200);
  });

  it("releases a completed stream and an iterator that fails after opening", async () => {
    const f = await setup();
    expect((await f.app.inject("/once")).statusCode).toBe(200);
    const broken = await f.app.inject("/broken");
    expect(broken.statusCode).toBe(200);
    expect(broken.body).toContain("fixture.error");
    expect(broken.body).not.toContain("private-stream-diagnostic");
    expect((await f.app.inject("/once")).statusCode).toBe(200);
  });

  it("ends an idle source at the overall deadline and makes its slot available", async () => {
    const f = await setup({ maxDurationMs: 250 });
    const stream = await openConnection(f.origin);
    await stream.closed;
    await vi.waitFor(() => expect(f.settled).toHaveBeenCalledTimes(1));
    expect(f.sourceClosed).toHaveBeenCalledTimes(1);
    expect((await f.app.inject("/once")).statusCode).toBe(200);
  });

  it("includes preflight reads in the connection deadline", async () => {
    const f = await setup({ maxDurationMs: 100 });
    await new Promise<void>((resolve, reject) => {
      const client = get(`${f.origin}/preflight`, { agent: false }, (response) => {
        response.resume();
        reject(new Error(`Unexpected preflight response ${response.statusCode}`));
      });
      clients.push(client);
      client.on("error", () => resolve());
      client.setTimeout(2000, () => client.destroy(new Error("Fixture timed out")));
    });
    await vi.waitFor(() => expect(f.settled).toHaveBeenCalledTimes(1));
    expect((await f.app.inject("/once")).statusCode).toBe(200);
  });

  it("closes active sources and releases admission during server shutdown", async () => {
    const f = await setup();
    const first = await openConnection(f.origin, "one");
    const second = await openConnection(f.origin, "two");
    await f.app.close();
    await Promise.all([first.closed, second.closed]);
    expect(f.gate.signal.aborted).toBe(true);
    expect(f.sourceClosed).toHaveBeenCalledTimes(2);
  });

  it("returns JSON 503 without starting a source when the concurrency backend fails", async () => {
    const limiter: ConcurrencyLimiter = {
      leaseTtlMs: 75_000,
      acquire: async () => {
        throw new Error("private-backend-details");
      },
    };
    const f = await setup({ limiter });
    const response = await f.app.inject("/once");
    expect(response.statusCode).toBe(503);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).not.toContain("private-backend-details");
    expect(f.open).not.toHaveBeenCalled();
  });

  it("rejects an unconfigured server instead of opening an unbounded stream", async () => {
    const app = Fastify({ logger: false });
    apps.push(app);
    app.setErrorHandler(apiErrorHandler);
    app.get("/events", (request, reply) =>
      sendSseEvents<FixtureEvent>(request, reply, {
        open: async () =>
          (async function* () {
            yield snapshot;
          })(),
        failure,
      }),
    );
    expect((await app.inject("/events")).statusCode).toBe(503);
  });
});
