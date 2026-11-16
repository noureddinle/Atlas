import { createHmac, randomUUID } from "node:crypto";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import {
  type KybFacts,
  type KybPolicy,
  type ProcessVerificationCasePayload,
  UNKNOWN_KYB_FACTS,
} from "@software/contract";
import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import {
  claimVerificationCase,
  createDatabase,
  createVerificationCase,
  type DatabaseTransaction,
  recordVerificationCaseLink,
  type Session,
  withTransaction,
} from "@software/db";
import {
  createMockVerificationProvider,
  createVoveProvider,
  type VerificationProvider,
} from "@software/gateways";
import Fastify from "fastify";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrationProvider } from "../../../../../../packages/db/src/migrations/provider.js";
import { createVerificationCasesProcessor } from "../../../../../worker/src/modules/verifications/cases/processing.js";
import type { AuthContext } from "../../../../src/middleware/index.js";
import {
  verificationCasesRoutes,
  verificationWebhookRoutes,
} from "../../../../src/modules/verifications/cases/routes.js";
import { createVerificationCasesService } from "../../../../src/modules/verifications/cases/service.js";
import { apiErrorHandler, configureValidation } from "../../../../src/plugins/index.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
describe.skipIf(!adminUrl)("hosted KYB and KYC workflow PostgreSQL", () => {
  const name = `hosted_verification_${randomUUID().replaceAll("-", "")}`;
  const admin = createDatabase({
    DATABASE_URL: adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
  });
  const target = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  target.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: target.href });
  const encryption = new FieldEncryptor({
    keyProvider: new LocalKeyProvider({
      keys: { fixture: Buffer.alloc(32, 5) },
      currentKeyId: "fixture",
    }),
  });
  const mock = createMockVerificationProvider();
  const kybPolicy: KybPolicy = {
    policyVersion: "workflow-fixture-v1",
    providerEnvironment: "sandbox",
    allowedCountries: ["MA"],
    prohibitedActivities: ["sandbox_prohibited"],
    lowRiskActivities: ["sandbox_low_risk"],
  };
  const processor = createVerificationCasesProcessor({
    db,
    encryption,
    provider: mock.provider,
    kybPolicy,
  });
  let created = false;
  let context: AuthContext;
  let other: AuthContext;
  const queue: ProcessVerificationCasePayload[] = [];
  let failQueue = false;
  async function enqueue(trx: DatabaseTransaction, payload: ProcessVerificationCasePayload) {
    if (failQueue) throw new Error("Synthetic enqueue outage");
    await sql`INSERT INTO verification_test_jobs (payload) VALUES (${JSON.stringify(payload)}::jsonb)`.execute(
      trx,
    );
    queue.push(payload);
  }
  const service = createVerificationCasesService({
    db,
    encryption,
    provider: mock.provider,
    enqueue,
  });

  beforeAll(async () => {
    await sql.raw(`CREATE DATABASE "${name}" WITH TEMPLATE template0`).execute(admin);
    created = true;
    const migrated = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    expect(migrated.error).toBeUndefined();
    await sql`CREATE TABLE verification_test_jobs (id BIGINT GENERATED ALWAYS AS IDENTITY, payload JSONB)`.execute(
      db,
    );
    const merchant = await db
      .insertInto("merchants")
      .values({
        type: "company",
        legal_name: "Synthetic company",
        display_name: "Synthetic company",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    async function actor(label: string): Promise<AuthContext> {
      const user = await db
        .insertInto("users")
        .values({
          email: `${label}@fixture.invalid`,
          full_name: "Synthetic user",
          password_hash: "synthetic",
          email_verified_at: new Date(),
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      await db
        .insertInto("merchant_members")
        .values({ merchant_id: merchant.id, user_id: user.id, role: "owner" })
        .execute();
      return {
        principal: { kind: "session", user, session: { id: randomUUID() } as Session },
        merchant: { merchantId: merchant.id, role: "owner" },
      };
    }
    context = await actor("owner");
    other = await actor("other");
  }, 30000);

  afterAll(async () => {
    encryption.clearCache();
    try {
      await db.destroy();
    } finally {
      try {
        if (created) await sql.raw(`DROP DATABASE "${name}" WITH (FORCE)`).execute(admin);
      } finally {
        await admin.destroy();
      }
    }
  });

  it("records provider rejection once and prevents resubmission", async () => {
    const verification = await fresh("kyb");
    if (!verification) throw new Error("Missing fixture");

    mock.setResult(verification.id, "rejected");

    await processor.process(payload(verification, "sync"));
    await processor.process(payload(verification, "sync"));

    const decisions = await db
      .selectFrom("kyb_decisions")
      .select(["decision", "reasons"])
      .where("verification_id", "=", verification.id)
      .execute();

    expect(decisions).toEqual([
      {
        decision: "rejected",
        reasons: ["provider_rejected"],
      },
    ]);

    expect(await service.kyb(context)).toMatchObject({
      verificationId: verification.id,
      status: "rejected",
      productionApproved: false,
      reasons: [
        {
          messageKey: "kyb.verification_rejected",
          fixable: false,
        },
      ],
    });

    await expect(
      service.resubmit(context, verification.id, "rejected-resubmit"),
    ).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it.each(["kyb", "kyc"] as const)(
    "keeps %s pending and releases the lease when VOVE returns an explicit failure",
    async (kind) => {
      const verification = await fresh(kind, context, "vove");
      if (!verification) throw new Error("Missing fixture");
      const send = vi.fn<typeof fetch>().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              success: false,
              refId: verification.id,
              status: kind === "kyb" ? "COMPLETED" : "successful",
            }),
          ),
      );
      const provider = createVoveProvider({
        apiKey: "synthetic-api-key",
        publicKey: "synthetic-public-key",
        webhookSecret: `whsec_${Buffer.alloc(32, 7).toString("base64")}`,
        apiUrl: "https://api.voveid.net",
        webUrl: "https://web.voveid.net",
        environment: "sandbox",
        fetch: send,
      });
      const worker = createVerificationCasesProcessor({ db, encryption, provider, kybPolicy });

      for (let attempt = 0; attempt < 2; attempt++) {
        await expect(worker.process(payload(verification, "sync"))).rejects.toMatchObject({
          code: "invalid_response",
        });
        expect(
          await db
            .selectFrom("verification_cases")
            .select([
              "status",
              "provider_status",
              "last_synced_at",
              "lease_token",
              "lease_expires_at",
            ])
            .where("id", "=", verification.id)
            .executeTakeFirstOrThrow(),
        ).toEqual({
          status: "pending",
          provider_status: null,
          last_synced_at: null,
          lease_token: null,
          lease_expires_at: null,
        });
      }

      expect(send).toHaveBeenCalledTimes(2);
      expect(
        await db
          .selectFrom("kyb_decisions")
          .select("id")
          .where("verification_id", "=", verification.id)
          .execute(),
      ).toEqual([]);
    },
  );

  async function fresh(kind: "kyb" | "kyc", subject = context, providerCode = "mock") {
    return withTransaction(db, (trx) =>
      createVerificationCase(trx, {
        merchant_id: context.merchant?.merchantId ?? "",
        verification_id: randomUUID(),
        kind,
        provider_code: providerCode,
        provider_environment: "sandbox",
        ...(kind === "kyc" && subject.principal.kind === "session"
          ? { subject_user_id: subject.principal.user.id }
          : {}),
      }),
    );
  }
  function payload(
    c: { id: string; merchant_id: string },
    operation: "dispatch" | "sync" = "dispatch",
  ): ProcessVerificationCasePayload {
    return { version: 1, merchantId: c.merchant_id, verificationId: c.id, operation };
  }

  it("creates one personal case for repeated starts and binds it to the caller", async () => {
    const a = await service.start(context, { kind: "kyc" }, "personal-start");
    const b = await service.start(context, { kind: "kyc" }, "personal-start");
    const c = await service.start(context, { kind: "kyc" }, "personal-start-new-key");
    expect(a).toEqual(b);
    expect(a).toEqual(c);
    const stored = await db
      .selectFrom("verification_cases")
      .selectAll()
      .where("id", "=", a.verificationId)
      .executeTakeFirstOrThrow();
    expect(stored.subject_user_id).toBe(
      context.principal.kind === "session" ? context.principal.user.id : "",
    );
    await processor.process(payload(stored));
    const response = await service.get(context, stored.id);
    expect(response.verification.hostedUrl).toContain("https://verification.invalid/kyc/");
    const privateRow = await db
      .selectFrom("verification_cases")
      .select("hosted_url_encrypted")
      .where("id", "=", stored.id)
      .executeTakeFirstOrThrow();
    expect(privateRow.hosted_url_encrypted).not.toContain("https://");
    await expect(service.get(other, stored.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("registers the case routes and rejects client-supplied subject or environment", async () => {
    const app = Fastify().withTypeProvider<ZodTypeProvider>();
    configureValidation(app);
    app.setErrorHandler(apiErrorHandler);
    app.decorateRequest("auth", null);
    app.addHook("preValidation", async (request) => {
      request.auth = context;
    });
    await app.register(verificationCasesRoutes, { service });
    const url = `/v1/merchants/${context.merchant?.merchantId}/verifications/cases`;
    const headers = {
      authorization: "Bearer synthetic-session",
      "idempotency-key": "http-personal-start",
    };
    try {
      const accepted = await app.inject({ method: "POST", url, headers, payload: { kind: "kyc" } });
      expect(accepted.statusCode).toBe(202);
      const verificationId = accepted.json().verificationId;
      expect(
        (await app.inject({ method: "GET", url: `${url}/${verificationId}`, headers })).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { kind: "kyc", subjectUserId: randomUUID() },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { kind: "kyb", providerEnvironment: "production" },
          })
        ).statusCode,
      ).toBe(400);
    } finally {
      await app.close();
    }
    await expect(service.get(null, randomUUID())).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("verifies the person without approving the merchant", async () => {
    const c = await fresh("kyc");
    if (!c) throw new Error("Missing fixture");
    mock.setResult(c.id, "verified");
    await processor.process(payload(c, "sync"));
    expect((await service.get(context, c.id)).verification.status).toBe("verified");
    expect(
      (
        await db
          .selectFrom("merchants")
          .select("status")
          .where("id", "=", c.merchant_id)
          .executeTakeFirstOrThrow()
      ).status,
    ).toBe("draft");
    expect((await service.kyb(context)).productionApproved).toBe(false);
  });

  it("processes production KYC independently of KYB policy configuration", async () => {
    if (context.principal.kind !== "session") throw new Error("Missing user");
    const c = await withTransaction(db, (trx) =>
      createVerificationCase(trx, {
        merchant_id: context.merchant?.merchantId ?? "",
        verification_id: randomUUID(),
        kind: "kyc",
        subject_user_id: context.principal.kind === "session" ? context.principal.user.id : "",
        provider_code: "mock",
        provider_environment: "production",
      }),
    );
    if (!c) throw new Error("Missing fixture");
    mock.setResult(c.id, "verified");
    const production: VerificationProvider = { ...mock.provider, environment: "production" };
    const personal = createVerificationCasesProcessor({ db, encryption, provider: production });
    await personal.process(payload(c, "sync"));
    expect((await service.get(context, c.id)).verification).toMatchObject({
      status: "verified",
      providerEnvironment: "production",
    });
  });

  it("holds production business evidence until an explicit matching policy is supplied", async () => {
    const c = await withTransaction(db, (trx) =>
      createVerificationCase(trx, {
        merchant_id: context.merchant?.merchantId ?? "",
        verification_id: randomUUID(),
        kind: "kyb",
        provider_code: "mock",
        provider_environment: "production",
      }),
    );
    if (!c) throw new Error("Missing fixture");
    mock.setResult(c.id, "completed", { ...UNKNOWN_KYB_FACTS });
    const production: VerificationProvider = { ...mock.provider, environment: "production" };
    const missingPolicy = createVerificationCasesProcessor({
      db,
      encryption,
      provider: production,
    });
    await expect(missingPolicy.process(payload(c, "sync"))).rejects.toThrow(
      "A KYB policy must be configured",
    );
    expect((await service.get(context, c.id)).verification.status).toBe("pending");
    const configured = createVerificationCasesProcessor({
      db,
      encryption,
      provider: production,
      kybPolicy: {
        ...kybPolicy,
        providerEnvironment: "production",
        policyVersion: "explicit-production-fixture-v1",
      },
    });
    await configured.process(payload(c, "sync"));
    const decision = await db
      .selectFrom("kyb_decisions")
      .select(["decision", "provider_environment", "policy_version"])
      .where("verification_id", "=", c.id)
      .executeTakeFirstOrThrow();
    expect(decision).toEqual({
      decision: "action_required",
      provider_environment: "production",
      policy_version: "explicit-production-fixture-v1",
    });
  });

  it("holds incomplete KYB and writes the same decision once", async () => {
    const c = await fresh("kyb");
    if (!c) throw new Error("Missing fixture");
    mock.setResult(c.id, "completed", { ...UNKNOWN_KYB_FACTS });
    await processor.process(payload(c, "sync"));
    await processor.process(payload(c, "sync"));
    const decisions = await db
      .selectFrom("kyb_decisions")
      .selectAll()
      .where("verification_id", "=", c.id)
      .execute();
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.decision).toBe("action_required");
    expect((await service.kyb(context)).reasons).toEqual([
      { messageKey: "kyb.verification_pending", fixable: false },
    ]);
    await expect(service.resubmit(context, c.id, "held-resubmit")).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("keeps clean sandbox business approval separate from production approval", async () => {
    const c = await fresh("kyb");
    if (!c) throw new Error("Missing fixture");
    const facts: KybFacts = {
      companyFound: true,
      companyActive: true,
      nameMatches: true,
      registrationMatches: true,
      ownersIdentified: true,
      ownersVerified: true,
      sanctionsHit: "none",
      pepHit: "none",
      documentsValid: true,
      activityCategory: "sandbox_low_risk",
      country: "MA",
    };
    mock.setResult(c.id, "completed", facts);
    await processor.process(payload(c, "sync"));
    expect(await service.kyb(context)).toMatchObject({
      status: "approved",
      productionApproved: false,
      reasons: [],
    });
  });

  it("fences a stale worker after its lease expires and another worker claims", async () => {
    const c = await fresh("kyc");
    if (!c) throw new Error("Missing fixture");
    const a = await withTransaction(db, (trx) =>
      claimVerificationCase(trx, { merchant_id: c.merchant_id, verification_id: c.id }),
    );
    expect(a).toBeDefined();
    expect(
      await withTransaction(db, (trx) =>
        claimVerificationCase(trx, { merchant_id: c.merchant_id, verification_id: c.id }),
      ),
    ).toBeUndefined();
    await db
      .updateTable("verification_cases")
      .set({ lease_expires_at: sql<Date>`statement_timestamp() - interval '1 second'` })
      .where("id", "=", c.id)
      .execute();
    const b = await withTransaction(db, (trx) =>
      claimVerificationCase(trx, { merchant_id: c.merchant_id, verification_id: c.id }),
    );
    if (!a || !b) throw new Error("Claims unavailable");
    const stale = await withTransaction(db, (trx) =>
      recordVerificationCaseLink(trx, {
        ...a.lease,
        hosted_url_encrypted: "synthetic-ciphertext",
        hosted_url_expires_at: new Date(Date.now() + 10000),
      }),
    );
    expect(stale).toBe(false);
    expect(b.lease.lease_token).not.toBe(a.lease.lease_token);
  });

  it("allows a confirmed business correction and keeps the case reference", async () => {
    const c = await fresh("kyb");
    if (!c) throw new Error("Missing fixture");
    mock.setResult(c.id, "completed", { ...UNKNOWN_KYB_FACTS, nameMatches: false }, [
      "name_mismatch",
    ]);
    await processor.process(payload(c, "sync"));
    expect((await service.kyb(context)).reasons).toContainEqual({
      messageKey: "kyb.update_company_name",
      fixable: true,
    });
    expect(await service.resubmit(context, c.id, "confirmed-correction")).toEqual({
      verificationId: c.id,
    });
    const requested = queue.at(-1);
    if (!requested) throw new Error("Renewal not queued");
    await processor.process(requested);
    expect((await service.get(context, c.id)).verification.hostedUrl).not.toBeNull();
    expect((await service.kyb(context)).status).toBe("pending");
  });

  it("commits its claim before provider I/O and hides expired links", async () => {
    const c = await fresh("kyc");
    if (!c) throw new Error("Missing fixture");
    const base = mock.provider.createHostedLink;
    const create = vi
      .spyOn(mock.provider, "createHostedLink")
      .mockImplementation(async (...args) => {
        // A separate pool connection can observe this only after the claim commits.
        const stored = await db
          .selectFrom("verification_cases")
          .select(["lease_token", "dispatch_started_at"])
          .where("id", "=", c.id)
          .executeTakeFirstOrThrow();
        expect(stored.lease_token).not.toBeNull();
        expect(stored.dispatch_started_at).not.toBeNull();
        return base(...args);
      });
    try {
      await processor.process(payload(c));
    } finally {
      create.mockRestore();
    }
    await db
      .updateTable("verification_cases")
      .set({ hosted_url_expires_at: new Date(Date.now() - 10000) })
      .where("id", "=", c.id)
      .execute();
    expect((await service.get(context, c.id)).verification.hostedUrl).toBeNull();
  });

  it("keeps unknown personal evidence held", async () => {
    const c = await fresh("kyc");
    if (!c) throw new Error("Missing fixture");
    const unknown: VerificationProvider = {
      ...mock.provider,
      async getEvidence(refId) {
        return {
          refId,
          providerStatus: "unrecognized",
          status: null,
          facts: null,
          fixableReasons: [],
        };
      },
    };
    const held = createVerificationCasesProcessor({ db, encryption, provider: unknown });
    await expect(held.process(payload(c, "sync"))).rejects.toMatchObject({
      code: "invalid_response",
    });
    expect((await service.get(context, c.id)).verification.status).toBe("pending");
  });

  it("rolls back case creation when enqueue fails", async () => {
    const before = await db
      .selectFrom("verification_cases")
      .select(sql<number>`count(*)::integer`.as("count"))
      .executeTakeFirstOrThrow();
    failQueue = true;
    try {
      await expect(service.start(other, { kind: "kyc" }, "enqueue-failure")).rejects.toThrow(
        "Synthetic enqueue outage",
      );
    } finally {
      failQueue = false;
    }
    const after = await db
      .selectFrom("verification_cases")
      .select(sql<number>`count(*)::integer`.as("count"))
      .executeTakeFirstOrThrow();
    expect(after.count).toBe(before.count);
  });

  it("renews a pending personal link once per durable request", async () => {
    const c = await fresh("kyc");
    if (!c) throw new Error("Missing fixture");
    await processor.process(payload(c));
    await service.resubmit(context, c.id, "renew-person");
    const request = queue.at(-1);
    if (!request) throw new Error("Renewal not queued");
    const renew = vi.spyOn(mock.provider, "renewHostedLink");
    await processor.process(request);
    await processor.process(request);
    expect(renew).toHaveBeenCalledTimes(1);
    renew.mockRestore();
  });

  it("deduplicates signed callbacks, processes the exact receipt, and preserves raw bytes", async () => {
    const secret = Buffer.alloc(32, 8);
    const p = createVoveProvider({
      environment: "sandbox",
      apiUrl: "https://api.voveid.net",
      webUrl: "https://web.voveid.net",
      apiKey: "synthetic",
      publicKey: "synthetic",
      webhookSecret: `whsec_${secret.toString("base64")}`,
    });
    const c = await withTransaction(db, (trx) =>
      createVerificationCase(trx, {
        merchant_id: context.merchant?.merchantId ?? "",
        verification_id: randomUUID(),
        kind: "kyb",
        provider_code: "vove",
        provider_environment: "sandbox",
      }),
    );
    if (!c) throw new Error("Missing fixture");
    const callbacks = createVerificationCasesService({ db, encryption, provider: p, enqueue });
    const app = Fastify().withTypeProvider<ZodTypeProvider>();
    configureValidation(app);
    app.setErrorHandler(apiErrorHandler);
    await app.register(verificationWebhookRoutes, { service: callbacks });
    const body = JSON.stringify({ refId: c.id, status: "COMPLETED" });
    const id = "msg_synthetic_workflow";
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac("sha256", secret)
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    const headers = {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    };
    try {
      expect(
        (await app.inject({ method: "POST", url: "/webhooks/vove", headers, payload: body }))
          .statusCode,
      ).toBe(204);
      expect(
        (await app.inject({ method: "POST", url: "/webhooks/vove", headers, payload: body }))
          .statusCode,
      ).toBe(204);
      expect(
        (await app.inject({ method: "POST", url: "/webhooks/vove", headers, payload: `${body} ` }))
          .statusCode,
      ).toBe(400);
      const events = await db
        .selectFrom("verification_webhook_events")
        .selectAll()
        .where("verification_id", "=", c.id)
        .execute();
      expect(events).toHaveLength(1);
      expect(events[0]?.processed_at).toBeNull();
      const fetched: VerificationProvider = {
        ...p,
        async getEvidence(refId) {
          return {
            refId,
            status: "completed",
            providerStatus: "COMPLETED",
            facts: { ...UNKNOWN_KYB_FACTS },
            fixableReasons: [],
          };
        },
      };
      const worker = createVerificationCasesProcessor({
        db,
        encryption,
        provider: fetched,
        kybPolicy,
      });
      const queued = queue.at(-1);
      if (!queued) throw new Error("Callback not queued");
      await worker.process(queued);
      await worker.process(queued);
      expect(
        (
          await db
            .selectFrom("verification_webhook_events")
            .select("processed_at")
            .where("id", "=", events[0]?.id ?? "")
            .executeTakeFirstOrThrow()
        ).processed_at,
      ).not.toBeNull();
    } finally {
      await app.close();
    }
  });
});
