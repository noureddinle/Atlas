import { randomUUID } from "node:crypto";
import { getConfig } from "@software/config";
import { VerificationCaseStreamEventSchema } from "@software/contract";
import { createSecretToken, type FieldEncryptor } from "@software/crypto";
import {
  claimVerificationCase,
  createVerificationCase,
  releaseVerificationCase,
} from "@software/db";
import { createMockVerificationProvider } from "@software/gateways";
import {
  MemoryRateLimiter,
  PostgresResourceChangeListener,
  type ResourceChangeTarget,
} from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createVerificationCasesProcessor } from "../../../../../worker/src/modules/verifications/cases/processing.js";
import { buildApp } from "../../../../src/app/index.js";
import { createIsolatedPostgres } from "../../../support/postgres.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
vi.mock("../../../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(
        new Error("Observing verification must not enqueue work"),
      );
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)("verification SSE with PostgreSQL and real API authentication", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "verification_sse",
  );
  const { db } = postgres;
  const merchantId = randomUUID();
  const otherMerchantId = randomUUID();
  const userIds = [randomUUID(), randomUUID(), randomUUID()] as const;
  const mock = createMockVerificationProvider();
  const notifications: ResourceChangeTarget[] = [];
  const listener = new PostgresResourceChangeListener({
    connectionString: postgres.databaseUrl,
    hub: {
      notify(target) {
        if (target.resource === "verification_case") notifications.push(target);
      },
      wakeAll() {},
    },
  });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let worker: ReturnType<typeof createVerificationCasesProcessor>;
  let encryption: FieldEncryptor | undefined;
  let origin: string;
  let sessions: Array<{ id: string; token: string }>;
  const path = (id: string, merchant = merchantId) =>
    `/v1/merchants/${merchant}/verifications/cases/${id}/stream`;
  const headers = (index = 0) => ({ authorization: `Bearer ${sessions[index]?.token}` });

  beforeAll(async () => {
    await postgres.start();
    listener.start();
    await vi.waitFor(() => expect(listener.connected).toBe(true));
    for (const id of [merchantId, otherMerchantId])
      await db
        .insertInto("merchants")
        .values({
          id,
          type: "company",
          legal_name: "Synthetic company",
          display_name: "Synthetic company",
        })
        .execute();
    for (const [index, id] of userIds.entries()) {
      await db
        .insertInto("users")
        .values({
          id,
          email: `${id}@fixture.invalid`,
          full_name: "Synthetic user",
          password_hash: "synthetic",
          email_verified_at: sql<Date>`statement_timestamp()`,
        })
        .execute();
      await db
        .insertInto("merchant_members")
        .values({
          merchant_id: index < 2 ? merchantId : otherMerchantId,
          user_id: id,
          role: "owner",
        })
        .execute();
    }
    app = await buildApp({
      db,
      logger: false,
      config: getConfig({
        DATABASE_URL: postgres.databaseUrl,
        AI_SERVICE_URL: "http://127.0.0.1:1",
        AI_SERVICE_SECRET: "synthetic-assistant-internal-secret-value",
        ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        API_KEY_PEPPER: "b".repeat(64),
        WEB_ORIGIN: "https://web.example.invalid",
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
      authRateLimiter: new MemoryRateLimiter({
        rule: { capacity: 10_000, refillPerSecond: 10_000 },
      }),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
      configureIntegrations(runtime) {
        encryption = runtime.crypto.fieldEncryptor;
        return {};
      },
    });
    if (!encryption) throw new Error("Missing fixture encryptor");
    worker = createVerificationCasesProcessor({
      db,
      encryption,
      provider: mock.provider,
      kybPolicy: {
        policyVersion: "sse-fixture-v1",
        providerEnvironment: "sandbox",
        allowedCountries: ["MA"],
        prohibitedActivities: ["synthetic_prohibited"],
        lowRiskActivities: ["synthetic_low_risk"],
      },
    });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });
  }, 30_000);

  beforeEach(async () => {
    sessions = [];
    for (const userId of userIds) {
      const secret = createSecretToken("session");
      const id = randomUUID();
      await db
        .insertInto("auth_sessions")
        .values({
          id,
          user_id: userId,
          token_hash: Buffer.from(secret.hash, "hex"),
          idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
          expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
        })
        .execute();
      sessions.push({ id, token: secret.token });
    }
    notifications.length = 0;
  });

  afterAll(async () => {
    const errors: unknown[] = [];
    for (const close of [() => app?.close(), () => listener.close(), () => postgres.close()]) {
      try {
        await close();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(errors, "Could not clean up verification SSE fixtures");
  }, 30_000);

  async function fresh(
    kind: "kyb" | "kyc" = "kyc",
    providerEnvironment: "sandbox" | "production" = "sandbox",
  ) {
    const row = await db.transaction().execute((trx) =>
      createVerificationCase(trx, {
        merchant_id: merchantId,
        verification_id: randomUUID(),
        kind,
        provider_code: providerEnvironment === "production" ? "vove" : "mock",
        provider_environment: providerEnvironment,
        ...(kind === "kyc" ? { subject_user_id: userIds[0] } : {}),
      }),
    );
    if (!row) throw new Error("Missing fixture case");
    return row;
  }
  function payload(c: { id: string; merchant_id: string }, operation: "dispatch" | "sync") {
    return { version: 1 as const, merchantId: c.merchant_id, verificationId: c.id, operation };
  }
  async function open(id: string) {
    const controller = new AbortController();
    const response = await fetch(`${origin}${path(id)}`, {
      headers: headers(),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
    });
    expect(response.status).toBe(200);
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing SSE body");
    let buffer = "";
    const decoder = new TextDecoder();
    return {
      async next() {
        for (;;) {
          const end = buffer.indexOf("\n\n");
          if (end >= 0) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const data = block.split("\n").find((line) => line.startsWith("data: "));
            if (data) return VerificationCaseStreamEventSchema.parse(JSON.parse(data.slice(6)));
            continue;
          }
          const chunk = await reader.read();
          if (chunk.done) return null;
          buffer += decoder.decode(chunk.value, { stream: true });
        }
      },
      async close() {
        controller.abort();
        await reader.cancel().catch(() => {});
      },
    };
  }

  it("streams queued links, review and verified outcomes through committed worker updates", async () => {
    const c = await fresh();
    const stream = await open(c.id);
    try {
      expect(await stream.next()).toMatchObject({
        type: "verification.case.snapshot",
        data: { verification: { status: "pending", hostedUrl: null } },
      });
      const started = Date.now();
      const linked = stream.next();
      await worker.process(payload(c, "dispatch"));
      expect(await linked).toMatchObject({
        type: "verification.case.snapshot",
        data: {
          verification: {
            status: "pending",
            hostedUrl: expect.stringContaining("https://verification.invalid/"),
          },
        },
      });
      expect(Date.now() - started).toBeLessThan(1500);
      for (const status of ["in_review", "verified"] as const) {
        const next = stream.next();
        mock.setResult(c.id, status);
        await worker.process(payload(c, "sync"));
        const event = await next;
        expect(event).toMatchObject({
          type: "verification.case.snapshot",
          data: { verification: { id: c.id, status } },
        });
        expect(JSON.stringify(event)).not.toMatch(
          /leaseToken|providerStatus|subjectUserId|facts|hostedUrlEncrypted/,
        );
      }
      expect(await stream.next()).toBeNull();
      await vi.waitFor(() =>
        expect(notifications.filter((n) => n.resourceId === c.id)).toHaveLength(3),
      );
      expect(notifications.filter((n) => n.resourceId === c.id)).toEqual(
        Array.from({ length: 3 }, () => ({
          resource: "verification_case",
          merchantId,
          resourceId: c.id,
          providerEnvironment: "sandbox",
        })),
      );
      expect(
        (
          await db
            .selectFrom("merchants")
            .select("status")
            .where("id", "=", merchantId)
            .executeTakeFirstOrThrow()
        ).status,
      ).toBe("draft");
    } finally {
      await stream.close();
    }
  });

  it("routes production-provenance case updates using the stored provider environment", async () => {
    const c = await fresh("kyc", "production");
    const stream = await open(c.id);
    try {
      expect(await stream.next()).toMatchObject({
        type: "verification.case.snapshot",
        data: { verification: { providerEnvironment: "production", status: "pending" } },
      });
      const next = stream.next();
      await db
        .updateTable("verification_cases")
        .set({ status: "in_review" })
        .where("id", "=", c.id)
        .execute();
      expect(await next).toMatchObject({
        type: "verification.case.snapshot",
        data: { verification: { providerEnvironment: "production", status: "in_review" } },
      });
      await vi.waitFor(() =>
        expect(notifications.filter((n) => n.resourceId === c.id)).toEqual([
          {
            resource: "verification_case",
            merchantId,
            resourceId: c.id,
            providerEnvironment: "production",
          },
        ]),
      );
    } finally {
      await stream.close();
    }
  });

  it("delivers updates only after commit and suppresses rolled-back changes", async () => {
    const c = await fresh();
    const stream = await open(c.id);
    try {
      await stream.next();
      const rollback = new Error("Synthetic rollback");
      await expect(
        db.transaction().execute(async (trx) => {
          await trx
            .updateTable("verification_cases")
            .set({ status: "in_review" })
            .where("id", "=", c.id)
            .execute();
          throw rollback;
        }),
      ).rejects.toBe(rollback);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(notifications.filter((n) => n.resourceId === c.id)).toEqual([]);
      const next = stream.next();
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable("verification_cases")
          .set({ status: "in_review" })
          .where("id", "=", c.id)
          .execute();
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(notifications.filter((n) => n.resourceId === c.id)).toEqual([]);
      });
      expect(await next).toMatchObject({
        type: "verification.case.snapshot",
        data: { verification: { status: "in_review" } },
      });
    } finally {
      await stream.close();
    }
  });

  it("keeps lease/version-only writes quiet", async () => {
    const c = await fresh();
    const claim = await db
      .transaction()
      .execute((trx) =>
        claimVerificationCase(trx, { merchant_id: merchantId, verification_id: c.id }),
      );
    if (!claim) throw new Error("Missing fixture lease");
    await db.transaction().execute((trx) => releaseVerificationCase(trx, claim.lease));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(notifications.filter((n) => n.resourceId === c.id)).toEqual([]);
  });

  it("isolates personal subjects, merchants and unauthenticated callers", async () => {
    const c = await fresh();
    if (!app) throw new Error("Missing fixture app");
    for (const index of [1, 2]) {
      const response = await app.inject({ url: path(c.id), headers: headers(index) });
      expect(response.statusCode).toBe(404);
      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.body).not.toContain("event:");
    }
    expect(
      (await app.inject({ url: path(c.id, otherMerchantId), headers: headers(2) })).statusCode,
    ).toBe(404);
    expect((await app.inject({ url: path(c.id) })).statusCode).toBe(401);
  });

  it("accepts session cookies and returns a final snapshot on reconnect", async () => {
    const c = await fresh();
    mock.setResult(c.id, "verified");
    await worker.process(payload(c, "sync"));
    if (!app) throw new Error("Missing fixture app");
    const response = await app.inject({
      url: path(c.id),
      headers: {
        cookie: `software_session=${sessions[0]?.token}`,
        "x-session-id": sessions[0]?.id ?? "",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.body).toContain('"status":"verified"');
    expect(response.body.match(/event: verification\.case\.snapshot/g)).toHaveLength(1);
  });

  it.each(["session", "membership"])(
    "closes an open stream after %s access is revoked",
    async (kind) => {
      const c = await fresh();
      const stream = await open(c.id);
      try {
        await stream.next();
        if (kind === "session")
          await db
            .updateTable("auth_sessions")
            .set({ revoked_at: sql<Date>`statement_timestamp()` })
            .where("id", "=", sessions[0]?.id ?? "")
            .execute();
        else
          await db
            .updateTable("merchant_members")
            .set({ role: "viewer" })
            .where("merchant_id", "=", merchantId)
            .where("user_id", "=", userIds[0] ?? "")
            .execute();
        const next = stream.next();
        await db
          .updateTable("verification_cases")
          .set({ status: "in_review" })
          .where("id", "=", c.id)
          .execute();
        expect(await next).toEqual({
          type: "verification.case.stream.error",
          data: { code: "access_denied" },
        });
        expect(await stream.next()).toBeNull();
      } finally {
        await stream.close();
        if (kind === "membership")
          await db
            .updateTable("merchant_members")
            .set({ role: "owner" })
            .where("merchant_id", "=", merchantId)
            .where("user_id", "=", userIds[0] ?? "")
            .execute();
      }
    },
  );

  it("closes completed KYB observation while unknown facts remain held", async () => {
    const c = await fresh("kyb");
    mock.setResult(c.id, "completed");
    await worker.process(payload(c, "sync"));
    if (!app) throw new Error("Missing fixture app");
    const response = await app.inject({ url: path(c.id), headers: headers() });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('"status":"completed"');
    expect(
      (
        await db
          .selectFrom("kyb_decisions")
          .select("decision")
          .where("verification_id", "=", c.id)
          .executeTakeFirstOrThrow()
      ).decision,
    ).toBe("action_required");
  });
});
