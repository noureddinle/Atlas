import { randomUUID } from "node:crypto";
import { createServer, type Server, type ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { getConfig } from "@software/config";
import type { ProcessAssistantJobPayload } from "@software/contract";
import { AssistantJobStreamEventSchema, AssistantScopeSchema } from "@software/contract";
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
  type AssistantProgressTarget,
  createAssistantClient,
  createAssistantGrants,
  createAssistantJobEncryption,
  JobQueue,
  MemoryRateLimiter,
  noopLogger,
  processAssistantJob,
  recoverAssistantJobsJob,
} from "@software/infra";
import { Redis } from "ioredis";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredAssistantProgress } from "../../../../worker/src/bootstrap/assistant/progress.js";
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
const REDIS_URL = process.env.ASSISTANT_TEST_REDIS_URL;

function gate() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function generationEvent(response: ServerResponse, type: string, data: unknown) {
  response.write(`event: ${type}\ndata: ${JSON.stringify({ type, data })}\n\n`);
}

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
    const serverErrors: unknown[] = [];
    let respond: () => Promise<{ status: number; body: unknown }>;
    let streamResponse: ((response: ServerResponse) => Promise<void>) | undefined;
    let server: Server;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let worker: ReturnType<typeof createAssistantWorkerService>;
    let encryption: FieldEncryptor;
    let consumer: JobQueue | undefined;
    let progress: Awaited<ReturnType<typeof createConfiguredAssistantProgress>>;
    let redis: Redis | undefined;
    let origin: string | undefined;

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
          expect(request.url).toBe("/internal/chat/stream");
          expect(request.headers["x-assistant-workload"]).toBe("background");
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
          if (result.status !== 200) {
            response.writeHead(result.status, { "content-type": "application/json" });
            response.end(JSON.stringify(result.body));
            return;
          }
          response.writeHead(200, { "content-type": "text/event-stream" });
          if (streamResponse) await streamResponse(response);
          generationEvent(response, "assistant.reply.complete", result.body);
          response.end();
        } catch (error) {
          serverErrors.push(error);
          if (!response.headersSent) response.writeHead(500);
          response.end();
        }
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing synthetic AI port");
      const config = getConfig({
        DATABASE_URL,
        ...(REDIS_URL ? { REDIS_URL } : {}),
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
      progress = await createConfiguredAssistantProgress(config, encryption);
      if (REDIS_URL) {
        redis = new Redis(REDIS_URL, { lazyConnect: true, retryStrategy: () => null });
        await redis.connect();
      }
      worker = createAssistantWorkerService({
        db,
        client: createAssistantClient(config),
        grants,
        encryption: createAssistantJobEncryption(encryption),
        ...(progress.store ? { progress: progress.store } : {}),
      });
    }, 30_000);

    beforeEach(async () => {
      requests.length = 0;
      serverErrors.length = 0;
      streamResponse = undefined;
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

    afterEach(async () => {
      if (redis) {
        const keys = await redis.keys(`software:test:assistant:progress:v1:${merchantId}:*`);
        if (keys.length) await redis.del(...keys);
      }
      expect(serverErrors).toEqual([]);
    });

    afterAll(async () => {
      await consumer?.stop();
      await progress?.close();
      await app?.close();
      redis?.disconnect();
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

    async function listen() {
      origin ??= await app.listen({ host: "127.0.0.1", port: 0 });
      return origin;
    }

    const jobBinding = (id: string) => ({
      merchantId,
      mode: "test" as const,
      assistantJobId: id,
      userId: userIds[0] as string,
      sessionId: sessionIds[0] as string,
    });
    const progressTarget = (id: string, attempt = 1): AssistantProgressTarget => ({
      ...jobBinding(id),
      attempt,
    });

    function progressKey(target: AssistantProgressTarget) {
      return `software:test:assistant:progress:v1:${target.merchantId}:${target.mode}:${target.assistantJobId}:${target.userId}:${target.sessionId}:${target.attempt}`;
    }

    function progressEvent(target: AssistantProgressTarget, sequence: number, text: string) {
      return {
        type: "assistant.job.progress" as const,
        data: { assistantJobId: target.assistantJobId, attempt: target.attempt, sequence, text },
      };
    }

    async function openEvents(id: string) {
      const controller = new AbortController();
      const response = await fetch(`${await listen()}${path}/${id}/events`, {
        headers: headers(),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
      });
      expect(response.status).toBe(200);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing SSE response body");
      const decoder = new TextDecoder();
      let buffer = "";

      return {
        async next() {
          while (true) {
            const end = buffer.indexOf("\n\n");
            if (end >= 0) {
              const block = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const data = block.split("\n").find((line) => line.startsWith("data: "));
              if (data) return AssistantJobStreamEventSchema.parse(JSON.parse(data.slice(6)));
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
      const response = await fetch(`${await listen()}${path}/${id}/events`, {
        headers: headers(),
        signal: AbortSignal.timeout(25_000),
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
    }, 25_000);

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

    describe.skipIf(!REDIS_URL)("encrypted Redis progress", () => {
      it("streams cumulative progress, resumes on reconnect, and removes it after completion", async () => {
        if (!redis || !progress.store) throw new Error("Missing test Redis");
        const id = await submit();
        const target = progressTarget(id);
        const partial = "Private synthetic partial answer";
        const finish = gate();
        streamResponse = async (response) => {
          // Cross the publisher's coalescing interval before emitting the first delta.
          await delay(300);
          generationEvent(response, "assistant.reply.delta", { text: partial.slice(0, 10) });
          await delay(300);
          generationEvent(response, "assistant.reply.delta", { text: partial.slice(10) });
          await finish.promise;
        };
        const outcome = process(id).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        );
        let stream: Awaited<ReturnType<typeof openEvents>> | undefined;
        try {
          await expect
            .poll(() => progress.store?.read(target))
            .toMatchObject({
              data: { text: partial, attempt: 1, sequence: 2 },
            });
          const [sequence, ciphertext] = await redis.hmget(
            progressKey(target),
            "sequence",
            "ciphertext",
          );
          expect(sequence).toBe("2");
          expect(ciphertext).toBeTruthy();
          expect(ciphertext).not.toContain(partial);
          expect(await redis.pttl(progressKey(target))).toBeGreaterThan(0);
          expect(await redis.pttl(progressKey(target))).toBeLessThanOrEqual(60_000);

          const pending = await app.inject({ url: `${path}/${id}`, headers: headers() });
          expect(pending.json().job).toMatchObject({ status: "running", result: null });
          expect(pending.body).not.toContain(partial);

          for (let connection = 0; connection < 2; connection++) {
            stream = await openEvents(id);
            expect(await stream.next()).toMatchObject({
              type: "assistant.job.snapshot",
              data: { job: { id, status: "running", result: null } },
            });
            expect(await stream.next()).toEqual(progressEvent(target, 2, partial));
            if (connection === 0) await stream.close();
          }

          finish.release();
          expect(await outcome).toEqual({ value: "succeeded" });
          expect(await stream?.next()).toMatchObject({
            type: "assistant.job.snapshot",
            data: { job: { id, status: "succeeded", result: answer } },
          });
          expect(await stream?.next()).toBeNull();
          expect(await redis.exists(progressKey(target))).toBe(0);
          const stored = await db
            .selectFrom("assistant_jobs")
            .select("result_encrypted")
            .where("id", "=", id)
            .executeTakeFirstOrThrow();
          expect(stored.result_encrypted).toBeTruthy();
          expect(stored.result_encrypted).not.toContain(answer.reply);
        } finally {
          finish.release();
          await stream?.close();
          await outcome;
        }
      }, 10_000);

      it("rejects stale sequences and reads only the current PostgreSQL attempt", async () => {
        if (!redis || !progress.store) throw new Error("Missing test Redis");
        const id = await submit();
        const target = { merchant_id: merchantId, mode: "test" as const, assistant_job_id: id };
        await claimAssistantJob(db, target);
        const first = progressTarget(id);
        await expect(
          progress.store.write(first, progressEvent(first, 3, "Old attempt")),
        ).resolves.toBe(true);
        const ttl = await redis.pttl(progressKey(first));
        await expect(progress.store.write(first, progressEvent(first, 2, "Stale"))).resolves.toBe(
          false,
        );
        await expect(
          progress.store.write(first, progressEvent(first, 3, "Duplicate")),
        ).resolves.toBe(false);
        expect(await redis.pttl(progressKey(first))).toBeLessThanOrEqual(ttl);
        await Promise.all(
          [4, 6, 5].map((sequence) =>
            progress.store?.write(first, progressEvent(first, sequence, `Old attempt ${sequence}`)),
          ),
        );
        await expect(progress.store.read(first)).resolves.toEqual(
          progressEvent(first, 6, "Old attempt 6"),
        );

        await db
          .updateTable("assistant_jobs")
          .set({ lease_expires_at: sql<Date>`statement_timestamp() - interval '1 second'` })
          .where("id", "=", id)
          .execute();
        const expired = await openEvents(id);
        try {
          expect(await expired.next()).toMatchObject({ type: "assistant.job.snapshot" });
          // A new attempt makes the expired attempt's cached text ineligible.
          const current = await claimAssistantJob(db, target);
          if (!current?.lease_token) throw new Error("Missing replacement lease");
          expect(current.attempts).toBe(2);
          const second = progressTarget(id, 2);
          await progress.store.write(second, progressEvent(second, 0, "Current attempt"));
          await progress.store.write(first, progressEvent(first, 7, "Late stale writer"));
          await progress.store.remove(first);
          await expect(progress.store.read(second)).resolves.toEqual(
            progressEvent(second, 0, "Current attempt"),
          );
          let currentEvent = await expired.next();
          if (currentEvent?.type === "assistant.job.snapshot") {
            expect(currentEvent.data.job.status).toBe("running");
            currentEvent = await expired.next();
          }
          expect(currentEvent).toEqual(progressEvent(second, 0, "Current attempt"));
          const encrypted = await createAssistantJobEncryption(encryption).encryptResult(
            jobBinding(id),
            answer,
          );
          await expect(
            completeAssistantJob(db, {
              ...target,
              lease_token: current.lease_token,
              result_encrypted: encrypted,
            }),
          ).resolves.toBe(true);
          expect(await expired.next()).toMatchObject({
            type: "assistant.job.snapshot",
            data: { job: { status: "succeeded", result: answer } },
          });
          expect(await expired.next()).toBeNull();
        } finally {
          await expired.close();
        }
      });

      it("stops a stale processor without removing its replacement's progress", async () => {
        if (!progress.store) throw new Error("Missing test Redis");
        const id = await submit();
        const first = progressTarget(id);
        const finish = gate();
        streamResponse = async (response) => {
          await finish.promise;
          generationEvent(response, "assistant.reply.delta", { text: "Stale generation" });
        };
        const outcome = process(id).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        );
        try {
          await expect.poll(() => progress.store?.read(first)).toEqual(progressEvent(first, 0, ""));
          await expect.poll(() => requests.length).toBe(1);
          await db
            .updateTable("assistant_jobs")
            .set({ lease_expires_at: sql<Date>`statement_timestamp() - interval '1 second'` })
            .where("id", "=", id)
            .execute();
          const replacement = await claimAssistantJob(db, {
            merchant_id: merchantId,
            mode: "test",
            assistant_job_id: id,
          });
          expect(replacement?.attempts).toBe(2);
          const second = progressTarget(id, 2);
          await progress.store.write(second, progressEvent(second, 0, "Replacement answer"));
          finish.release();
          expect(await outcome).toEqual({ value: "skipped" });
          await expect(progress.store.read(first)).resolves.toBeNull();
          await expect(progress.store.read(second)).resolves.toEqual(
            progressEvent(second, 0, "Replacement answer"),
          );
          expect(
            await db
              .selectFrom("assistant_jobs")
              .select(["status", "attempts", "lease_token", "result_encrypted"])
              .where("id", "=", id)
              .executeTakeFirst(),
          ).toEqual({
            status: "running",
            attempts: 2,
            lease_token: replacement?.lease_token,
            result_encrypted: null,
          });
        } finally {
          finish.release();
          await outcome;
        }
      });

      it("withholds tampered ciphertext while keeping snapshots and final results available", async () => {
        if (!redis || !progress.store) throw new Error("Missing test Redis");
        const id = await submit();
        const job = await claimAssistantJob(db, {
          merchant_id: merchantId,
          mode: "test",
          assistant_job_id: id,
        });
        if (!job?.lease_token) throw new Error("Missing lease");
        const target = progressTarget(id);
        await progress.store.write(target, progressEvent(target, 1, "Private cached answer"));
        await redis.hset(progressKey(target), "sequence", "2");
        await expect(progress.store.read(target)).rejects.toHaveProperty(
          "code",
          "service_unavailable",
        );
        const stream = await openEvents(id);
        try {
          expect(await stream.next()).toMatchObject({
            type: "assistant.job.snapshot",
            data: { job: { status: "running", result: null } },
          });
          const encrypted = await createAssistantJobEncryption(encryption).encryptResult(
            jobBinding(id),
            answer,
          );
          await completeAssistantJob(db, {
            merchant_id: merchantId,
            mode: "test",
            assistant_job_id: id,
            lease_token: job.lease_token,
            result_encrypted: encrypted,
          });
          expect(await stream.next()).toMatchObject({
            type: "assistant.job.snapshot",
            data: { job: { status: "succeeded", result: answer } },
          });
          expect(await stream.next()).toBeNull();
        } finally {
          await stream.close();
        }
      });

      it("completes a job when the worker's Redis connection is unavailable", async () => {
        const unavailable = await createConfiguredAssistantProgress(
          {
            NODE_ENV: "test",
            REDIS_URL: "redis://127.0.0.1:1",
          },
          encryption,
        );
        const warn = vi.fn();
        try {
          if (!unavailable.store) throw new Error("Missing unavailable test store");
          const isolatedWorker = createAssistantWorkerService({
            db,
            grants,
            encryption: createAssistantJobEncryption(encryption),
            client: createAssistantClient({
              AI_SERVICE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
              AI_SERVICE_SECRET: "synthetic-assistant-internal-secret-value",
            }),
            progress: unavailable.store,
            logger: { warn },
          });
          const id = await submit();
          await expect(
            isolatedWorker.process(payloadFor(id), new AbortController().signal),
          ).resolves.toBe("succeeded");
          expect(warn).toHaveBeenCalledTimes(1);
          expect(JSON.stringify(warn.mock.calls)).not.toContain("Private synthetic request");
          const response = await app.inject({ url: `${path}/${id}/events`, headers: headers() });
          expect(response.body).toContain('"status":"succeeded"');
          expect(response.body).toContain(answer.reply);
          expect(response.body).not.toContain("unavailable");
        } finally {
          await unavailable.close();
        }
      });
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
