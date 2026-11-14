import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { getConfig } from "@software/config";
import type { ProcessAssistantJobPayload } from "@software/contract";
import { AssistantScopeSchema } from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import { createSecretToken } from "@software/crypto";
import {
  claimAssistantJob,
  completeAssistantJob,
  createDatabase,
  expireAssistantJobs,
  pruneAssistantJobs,
} from "@software/db";
import {
  createAssistantClient,
  createAssistantGrants,
  createAssistantJobEncryption,
  JobQueue,
  MemoryRateLimiter,
  noopLogger,
  processAssistantJob,
  recoverAssistantJobsJob,
} from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAssistantHandler,
  createAssistantRecoveryHandler,
  createAssistantService as createAssistantWorkerService,
} from "../../../../worker/src/modules/assistant/index.js";
import { buildApp } from "../../../src/app/index.js";

const state = vi.hoisted(() => ({
  schema: `assistant_test_${crypto.randomUUID().replaceAll("-", "")}`,
  queue: undefined as JobQueue | undefined,
}));
vi.mock("../../../src/bootstrap/index.js", async (original) => ({
  ...(await original<typeof import("../../../src/bootstrap/index.js")>()),
  createApiJobQueue(config: { DATABASE_URL: string }) {
    state.queue = new JobQueue({
      connectionString: config.DATABASE_URL,
      schema: state.schema,
      role: "producer",
      jobs: [processAssistantJob, recoverAssistantJobsJob],
    });
    return state.queue;
  },
}));

const DATABASE_URL = process.env.ASSISTANT_TEST_DATABASE_URL;

describe.skipIf(!DATABASE_URL)(
  "assistant jobs with real PostgreSQL, pg-boss and a synthetic AI HTTP server",
  () => {
    const db = createDatabase({ DATABASE_URL: DATABASE_URL ?? "" });
    const merchantId = randomUUID();
    const userIds = [randomUUID(), randomUUID()];
    const sessionIds = [randomUUID(), randomUUID()];
    const secrets = [createSecretToken("session"), createSecretToken("session")];
    const signingKey = "c".repeat(64);
    const grants = createAssistantGrants(Buffer.from(signingKey, "hex"));
    const path = `/v1/merchants/${merchantId}/test/assistant/jobs`;
    const headers = (index = 0) => ({
      authorization: `Bearer ${secrets[index]?.token}`,
      "idempotency-key": "assistant-request",
    });
    const answer = { reply: "Synthetic completed answer", citations: [], actions: [] };
    const requests: Record<string, unknown>[] = [];
    let respond: () => Promise<{ status: number; body: unknown }>;
    let server: Server;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let worker: ReturnType<typeof createAssistantWorkerService>;
    let encryption: FieldEncryptor;
    let consumer: JobQueue | undefined;

    beforeAll(async () => {
      await db
        .insertInto("merchants")
        .values({
          id: merchantId,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Assistant fixture",
          display_name: "Assistant fixture",
          ae_number: `AE-${merchantId}`,
        })
        .execute();
      for (let index = 0; index < userIds.length; index++) {
        await db
          .insertInto("users")
          .values({
            id: userIds[index] as string,
            email: `${userIds[index]}@example.invalid`,
            password_hash: "synthetic-unused",
            full_name: "Assistant fixture",
            email_verified_at: sql<Date>`statement_timestamp()`,
            preferred_lang: "ary",
          })
          .execute();
        await db
          .insertInto("merchant_members")
          .values({
            merchant_id: merchantId,
            user_id: userIds[index] as string,
            role: index === 0 ? "owner" : "viewer",
          })
          .execute();
        await db
          .insertInto("auth_sessions")
          .values({
            id: sessionIds[index] as string,
            user_id: userIds[index] as string,
            token_hash: Buffer.from(secrets[index]?.hash ?? "", "hex"),
            idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
            expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
          })
          .execute();
      }
      server = createServer(async (request, response) => {
        try {
          expect(request.url).toBe("/internal/chat");
          expect(request.headers["x-internal-secret"]).toBe(
            "synthetic-assistant-internal-secret-value",
          );
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<
            string,
            unknown
          >;
          const scope = AssistantScopeSchema.parse(body.scope);
          expect(grants.verify(scope.toolToken)).toMatchObject({
            userId: userIds[0],
            sessionId: sessionIds[0],
            merchantId,
            mode: "test",
            channel: "chat",
          });
          expect(body.locale).toBe("ary");
          requests.push(body);
          const result = await respond();
          response.writeHead(result.status, { "content-type": "application/json" });
          response.end(JSON.stringify(result.body));
        } catch {
          response.writeHead(500).end();
        }
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing synthetic AI port");
      const config = getConfig({
        DATABASE_URL,
        AI_SERVICE_URL: `http://127.0.0.1:${address.port}`,
        AI_SERVICE_SECRET: "synthetic-assistant-internal-secret-value",
        ASSISTANT_TOOL_SIGNING_KEY: signingKey,
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        API_KEY_PEPPER: "b".repeat(64),
        WEB_ORIGIN: "http://localhost:5173",
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      });
      app = await buildApp({
        config,
        db,
        logger: false,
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
      worker = createAssistantWorkerService({
        db,
        client: createAssistantClient(config),
        grants,
        encryption: createAssistantJobEncryption(encryption),
      });
    }, 30_000);

    beforeEach(async () => {
      requests.length = 0;
      respond = async () => ({ status: 200, body: answer });
      await state.queue?.boss.deleteAllJobs(processAssistantJob.name);
      await db.deleteFrom("assistant_jobs").where("merchant_id", "=", merchantId).execute();
      await db.deleteFrom("idempotency_keys").where("user_id", "in", userIds).execute();
      await db
        .updateTable("auth_sessions")
        .set({ revoked_at: null })
        .where("id", "in", sessionIds)
        .execute();
    });

    afterAll(async () => {
      await consumer?.stop();
      await app?.close();
      if (server)
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
      await sql`DROP SCHEMA IF EXISTS ${sql.id(state.schema)} CASCADE`.execute(db);
      await db.deleteFrom("assistant_jobs").where("merchant_id", "=", merchantId).execute();
      await db.deleteFrom("idempotency_keys").where("user_id", "in", userIds).execute();
      await db.deleteFrom("merchants").where("id", "=", merchantId).execute();
      await db.deleteFrom("users").where("id", "in", userIds).execute();
      await db.destroy();
    }, 30_000);

    async function submit(index = 0) {
      const response = await app.inject({
        method: "POST",
        url: path,
        headers: headers(index),
        payload: { message: "Private synthetic request" },
      });
      expect(response.statusCode).toBe(202);
      expect(response.headers["cache-control"]).toBe("no-store");
      return response.json().job.id as string;
    }
    const payloadFor = (assistantJobId: string): ProcessAssistantJobPayload => ({
      version: 1,
      merchantId,
      mode: "test",
      assistantJobId,
    });
    const process = (id: string) => worker.process(payloadFor(id), new AbortController().signal);

    it("creates one encrypted request and one queue message, including authorized replay", async () => {
      const id = await submit();
      expect(await submit()).toBe(id);
      const rows = await db
        .selectFrom("assistant_jobs")
        .selectAll()
        .where("merchant_id", "=", merchantId)
        .execute();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.request_encrypted).not.toContain("Private synthetic request");
      const jobs = await state.queue?.boss.findJobs(processAssistantJob.name);
      expect(jobs).toHaveLength(1);
      expect(jobs?.[0]?.data).toEqual(payloadFor(id));
      await expect(process(id)).resolves.toBe("succeeded");
      const result = await app.inject({ url: `${path}/${id}`, headers: headers() });
      expect(result.statusCode).toBe(200);
      expect(result.json().job).toMatchObject({ status: "succeeded", result: answer });
      expect(JSON.stringify(result.json())).not.toContain("encrypted");
      const stream = await app.inject({ url: `${path}/${id}/events`, headers: headers() });
      expect(stream.statusCode).toBe(200);
      expect(stream.headers["content-type"]).toContain("text/event-stream");
      const frame = stream.body.split("\n").find((line) => line.startsWith("data: "));
      expect(JSON.parse(frame?.slice(6) ?? "")).toMatchObject({
        type: "assistant.job.snapshot",
        data: { job: { id, status: "succeeded", result: answer } },
      });
      expect(stream.body).not.toContain("encrypted");
      expect(await process(id)).toBe("skipped");
      expect(requests).toHaveLength(1);
    });

    it("rolls back the request and idempotency claim when enqueue fails", async () => {
      if (!state.queue) throw new Error("Missing producer");
      const send = vi
        .spyOn(state.queue, "send")
        .mockRejectedValueOnce(new Error("synthetic enqueue outage"));
      try {
        const response = await app.inject({
          method: "POST",
          url: path,
          headers: headers(),
          payload: { message: "Private synthetic request" },
        });
        expect(response.statusCode).toBe(503);
        expect(
          await db
            .selectFrom("assistant_jobs")
            .select("id")
            .where("merchant_id", "=", merchantId)
            .execute(),
        ).toHaveLength(0);
        expect(
          await db
            .selectFrom("idempotency_keys")
            .select("id")
            .where("user_id", "in", userIds)
            .execute(),
        ).toHaveLength(0);
      } finally {
        send.mockRestore();
      }
    });

    it("isolates results and idempotency keys between users and modes", async () => {
      const id = await submit();
      expect((await app.inject({ url: `${path}/${id}`, headers: headers(1) })).statusCode).toBe(
        404,
      );
      expect(
        (await app.inject({ url: `${path.replace("/test/", "/live/")}/${id}`, headers: headers() }))
          .statusCode,
      ).toBe(404);
      expect(await submit(1)).not.toBe(id);
      for (const [streamPath, streamHeaders] of [
        [`${path}/${id}/events`, headers(1)],
        [`${path.replace("/test/", "/live/")}/${id}/events`, headers()],
      ] as const) {
        const stream = await app.inject({ url: streamPath, headers: streamHeaders });
        expect(stream.statusCode).toBe(404);
        expect(stream.headers["content-type"]).toContain("application/json");
        expect(stream.body).not.toContain("assistant.job.snapshot");
      }
    });

    it("stops an open SSE subscription when its session is revoked", async () => {
      const id = await submit();
      const origin = await app.listen({ host: "127.0.0.1", port: 0 });
      const response = await fetch(`${origin}${path}/${id}/events`, {
        headers: headers(),
        signal: AbortSignal.timeout(5_000),
      });
      expect(response.status).toBe(200);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing SSE response body");
      const decoder = new TextDecoder();

      try {
        let initial = "";
        while (!initial.includes("\n\n")) {
          const chunk = await reader.read();
          if (chunk.done) throw new Error("SSE ended before its initial snapshot");
          initial += decoder.decode(chunk.value, { stream: true });
        }
        expect(initial).toContain("assistant.job.snapshot");
        expect(initial).toContain('"status":"queued"');

        await db
          .updateTable("auth_sessions")
          .set({ revoked_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", sessionIds[0] as string)
          .execute();

        let remaining = "";
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          remaining += decoder.decode(chunk.value, { stream: true });
        }
        remaining += decoder.decode();
        expect(remaining).toContain("assistant.stream.error");
        expect(remaining).toContain('"code":"access_denied"');
        expect(remaining).not.toContain("Private synthetic request");
        expect(remaining).not.toContain("encrypted");
        expect(
          await db
            .selectFrom("assistant_jobs")
            .select("status")
            .where("id", "=", id)
            .executeTakeFirst(),
        ).toEqual({ status: "queued" });
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    });

    it("rejects revoked access before replay or inference", async () => {
      const id = await submit();
      await db
        .updateTable("auth_sessions")
        .set({ revoked_at: sql<Date>`statement_timestamp()` })
        .where("id", "=", sessionIds[0] as string)
        .execute();
      expect(
        (
          await app.inject({
            method: "POST",
            url: path,
            headers: headers(),
            payload: { message: "Private synthetic request" },
          })
        ).statusCode,
      ).toBe(401);
      await expect(process(id)).rejects.toHaveProperty("name", "PermanentJobError");
      const job = await db
        .selectFrom("assistant_jobs")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
      expect(job).toMatchObject({
        status: "failed",
        failure_code: "access_denied",
        result_encrypted: null,
      });
      expect(requests).toHaveLength(0);
    });

    it("withholds an answer when access is revoked during inference", async () => {
      const id = await submit();
      respond = async () => {
        await db
          .updateTable("auth_sessions")
          .set({ revoked_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", sessionIds[0] as string)
          .execute();
        return { status: 200, body: answer };
      };
      await expect(process(id)).rejects.toHaveProperty("name", "PermanentJobError");
      expect(
        await db
          .selectFrom("assistant_jobs")
          .select(["status", "failure_code", "result_encrypted"])
          .where("id", "=", id)
          .executeTakeFirst(),
      ).toEqual({ status: "failed", failure_code: "access_denied", result_encrypted: null });
    });

    it("caps transient AI failures at three attempts and publishes a safe terminal code", async () => {
      const id = await submit();
      respond = async () => ({
        status: 503,
        body: { privateDiagnostic: "synthetic provider details" },
      });
      await expect(process(id)).rejects.toThrow("will be retried");
      await expect(process(id)).rejects.toThrow("will be retried");
      await expect(process(id)).rejects.toHaveProperty("name", "PermanentJobError");
      expect(requests).toHaveLength(3);
      const response = await app.inject({ url: `${path}/${id}`, headers: headers() });
      expect(response.json().job).toMatchObject({
        status: "failed",
        failureCode: "assistant_unavailable",
        result: null,
      });
      expect(JSON.stringify(response.json())).not.toContain("privateDiagnostic");
    });

    it("claims once across connections and fences an expired owner", async () => {
      const id = await submit();
      const target = { merchant_id: merchantId, mode: "test" as const, assistant_job_id: id };
      const claims = await Promise.all([
        claimAssistantJob(db, target),
        claimAssistantJob(db, target),
      ]);
      const first = claims.find(Boolean);
      expect(claims.filter(Boolean)).toHaveLength(1);
      await db
        .updateTable("assistant_jobs")
        .set({ lease_expires_at: sql<Date>`statement_timestamp() - interval '1 second'` })
        .where("id", "=", id)
        .execute();
      const second = await claimAssistantJob(db, target);
      expect(second?.lease_token).not.toBe(first?.lease_token);
      expect(
        await completeAssistantJob(db, {
          ...target,
          lease_token: first?.lease_token ?? "",
          result_encrypted: "stale",
        }),
      ).toBe(false);
      expect(
        await completeAssistantJob(db, {
          ...target,
          lease_token: second?.lease_token ?? "",
          result_encrypted: "current",
        }),
      ).toBe(true);
    });

    it("recovers abandoned jobs and prunes only expired terminal records", async () => {
      const id = await submit();
      await state.queue?.boss.deleteAllJobs(processAssistantJob.name);
      await db
        .updateTable("assistant_jobs")
        .set({ updated_at: sql<Date>`statement_timestamp() - interval '2 minutes'` })
        .where("id", "=", id)
        .execute();
      const recover = createAssistantRecoveryHandler({ db, queue: state.queue as JobQueue });
      const context = {
        id: randomUUID(),
        attempt: 0,
        signal: new AbortController().signal,
        logger: noopLogger,
      };
      await recover({ version: 1 }, context);
      await recover({ version: 1 }, context);
      expect(await state.queue?.boss.findJobs(processAssistantJob.name)).toHaveLength(1);
      await db
        .updateTable("assistant_jobs")
        .set({ created_at: sql<Date>`statement_timestamp() - interval '2 days'` })
        .where("id", "=", id)
        .execute();
      await expireAssistantJobs(db);
      expect(
        (
          await db
            .selectFrom("assistant_jobs")
            .select("status")
            .where("id", "=", id)
            .executeTakeFirst()
        )?.status,
      ).toBe("failed");
      await pruneAssistantJobs(db);
      expect(
        await db.selectFrom("assistant_jobs").select("id").where("id", "=", id).executeTakeFirst(),
      ).toBeDefined();
      await db
        .updateTable("assistant_jobs")
        .set({ completed_at: sql<Date>`statement_timestamp() - interval '8 days'` })
        .where("id", "=", id)
        .execute();
      await pruneAssistantJobs(db);
      expect(
        await db.selectFrom("assistant_jobs").select("id").where("id", "=", id).executeTakeFirst(),
      ).toBeUndefined();
    });

    it("fails an exhausted lease abandoned by a crashed worker", async () => {
      const id = await submit();
      const target = { merchant_id: merchantId, mode: "test" as const, assistant_job_id: id };
      for (let attempt = 0; attempt < 3; attempt++) {
        expect(await claimAssistantJob(db, target)).toBeDefined();
        await db
          .updateTable("assistant_jobs")
          .set({ lease_expires_at: sql<Date>`statement_timestamp() - interval '1 second'` })
          .where("id", "=", id)
          .execute();
      }
      expect(await claimAssistantJob(db, target)).toBeUndefined();
      await expireAssistantJobs(db);
      expect(
        await db
          .selectFrom("assistant_jobs")
          .select(["status", "failure_code", "attempts"])
          .where("id", "=", id)
          .executeTakeFirst(),
      ).toEqual({ status: "failed", failure_code: "assistant_unavailable", attempts: 3 });
    });

    it("processes a submitted HTTP request through a real pg-boss consumer", async () => {
      const id = await submit();
      consumer = new JobQueue({
        connectionString: DATABASE_URL as string,
        schema: state.schema,
        jobs: [processAssistantJob],
      });
      await consumer.start();
      await consumer.work(processAssistantJob, createAssistantHandler(worker), {
        concurrency: 1,
        batchSize: 1,
        pollingIntervalSeconds: 0.5,
        notifyPollingIntervalSeconds: 0.5,
      });
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const response = await app.inject({ url: `${path}/${id}`, headers: headers() });
        if (response.json().job.status === "succeeded") {
          expect(response.json().job.result).toEqual(answer);
          return;
        }
        await delay(25);
      }
      throw new Error("Assistant worker did not complete the queued request");
    }, 15_000);
  },
);
