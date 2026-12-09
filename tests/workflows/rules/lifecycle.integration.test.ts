import { createHash, randomUUID } from "node:crypto";
import { getConfig } from "@atlas/config";
import {
  EnableChatMoneyRuleResponseSchema,
  type MemberRole,
  type MoneyRuleDefinition,
  MoneyRuleListResponseSchema,
  MoneyRuleResponseSchema,
  PaymentSchema,
  type ProcessMoneyRuleRunPayload,
} from "@atlas/contract";
import { type ApiKeyHasher, createSecretToken, type FieldEncryptor } from "@atlas/crypto";
import {
  appendOutboxEvent,
  claimChatRun,
  completeChatRun,
  createApiKey,
  createDatabase,
  createEarmark,
  findEarmarkById,
  findPlatformLedgerAccount,
  insertChatRun,
  postLedgerTransaction,
  provisionWallet,
  withTransaction,
} from "@atlas/db";
import {
  createChatRunEncryption,
  type JobQueue,
  type Logger,
  MemoryRateLimiter,
} from "@atlas/infra";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../apps/api/src/app/index.js";
import {
  createMoneyRuleDispatchHandler,
  createMoneyRuleProcessor,
  executePaymentEarmark,
} from "../../../apps/worker/src/modules/rules/index.js";
import { migrationProvider } from "../../../packages/db/src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const system = { kind: "system", name: "api" } as const;

vi.mock("../../../apps/api/src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../apps/api/src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(new Error("Money rule routes must not enqueue"));
      return queue;
    }),
  };
});

/** The derivation the Chat approval route uses; pinned so approvals stay retry-safe. */
function chatRuleId(merchantId: string, chatRunId: string, actionIndex: number): string {
  const hash = createHash("sha256")
    .update(`atlas:chat-money-rule:v1:${merchantId}:${chatRunId}:${actionIndex}`)
    .digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `8${hash.slice(13, 16)}`,
    `8${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join("-");
}

function earmarkRule(earmarkId: string, walletId: string, basisPoints = 2000): MoneyRuleDefinition {
  return {
    name: "Reserve 20% of captured payments",
    trigger: { type: "payment.succeeded", walletId },
    action: {
      type: "set_earmark",
      earmarkId,
      allocation: { type: "percentage", basisPoints },
    },
    dailyAmountCapMinor: null,
  };
}

describe.skipIf(!adminUrl)("money rule lifecycle across the API and the rules worker", () => {
  const name = `rules_${randomUUID().replaceAll("-", "")}`;
  const admin = createDatabase({
    DATABASE_URL: adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
  });
  const target = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  target.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: target.href });
  let created = false;
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let hasher: ApiKeyHasher;
  let encryptor: FieldEncryptor;
  let providerId: number;

  beforeAll(async () => {
    await sql`CREATE DATABASE ${sql.id(name)} WITH TEMPLATE template0`.execute(admin);
    created = true;
    const { error } = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    if (error) throw error;

    providerId = (
      await db
        .insertInto("payment_providers")
        .values({
          code: `rules_${randomUUID().replaceAll("-", "")}`,
          name: "Synthetic money rule fixture provider",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;

    const limiter = () =>
      new MemoryRateLimiter({ rule: { capacity: 10_000, refillPerSecond: 10_000 } });
    app = await buildApp({
      db,
      logger: false,
      config: getConfig({
        DATABASE_URL: target.href,
        AI_SERVICE_URL: "http://127.0.0.1:1",
        AI_SERVICE_SECRET: "synthetic-chat-internal-secret-value",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        API_KEY_PEPPER: "b".repeat(64),
        WEB_ORIGIN: "https://web.example.invalid",
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
      authRateLimiter: limiter(),
      callbackRateLimiter: limiter(),
      merchantRateLimiter: limiter(),
      apiKeyRateLimiter: limiter(),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
      configureIntegrations(runtime) {
        hasher = runtime.crypto.apiKeyHasher;
        encryptor = runtime.crypto.fieldEncryptor;
        return {};
      },
    });
  }, 60_000);

  afterAll(async () => {
    try {
      await app?.close();
      await db.destroy();
    } finally {
      try {
        if (created) await sql`DROP DATABASE ${sql.id(name)} WITH (FORCE)`.execute(admin);
      } finally {
        await admin.destroy();
      }
    }
  }, 30_000);

  function api() {
    if (!app) throw new Error("The HTTP fixture has not started");
    return app;
  }

  /** An approved merchant whose Main account holds 100 MAD of available funds. */
  async function merchant() {
    const merchantId = randomUUID();
    await db
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Money rule fixture",
        display_name: "Money rule fixture",
        ae_number: `AE-${merchantId}`,
      })
      .execute();
    const walletId = await withTransaction(db, async (trx) => {
      const scope = { merchant_id: merchantId, payment_provider_id: providerId };
      await trx
        .insertInto("provider_accounts")
        .values({ ...scope, active: true, external_merchant_id: randomUUID() })
        .execute();
      await trx
        .insertInto("merchant_verifications")
        .values({
          ...scope,
          method: "provider_kyc",
          status: "verified",
          level: "level_1",
          provider_reference: randomUUID(),
        })
        .execute();
      const wallet = await provisionWallet(trx, { ...scope, currency: "MAD" });
      const counter = await findPlatformLedgerAccount(trx, {
        currency: "MAD",
        account_type: "adjustments",
      });
      if (!wallet || !counter) throw new Error("Expected fixture ledger accounts");
      await postLedgerTransaction(trx, {
        merchant_id: merchantId,
        actor: system,
        type: "adjustment",
        idempotency_key: randomUUID(),
        reason: "test.synthetic_opening_balance",
        entries: [
          { account_id: counter.id, direction: "debit", amount_minor: 10_000n, currency: "MAD" },
          {
            account_id: wallet.accounts.available.id,
            direction: "credit",
            amount_minor: 10_000n,
            currency: "MAD",
          },
        ],
      });
      return wallet.wallet.id;
    });
    return { merchantId, walletId };
  }

  async function member(merchantId: string, role: MemberRole) {
    const userId = randomUUID();
    await db
      .insertInto("users")
      .values({
        id: userId,
        email: `${userId}@example.invalid`,
        password_hash: "synthetic-unused",
        full_name: "Money rule fixture",
        email_verified_at: sql<Date>`statement_timestamp()`,
      })
      .execute();
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: userId, role })
      .execute();
    const secret = createSecretToken("session");
    const session = await db
      .insertInto("auth_sessions")
      .values({
        user_id: userId,
        token_hash: Buffer.from(secret.hash, "hex"),
        idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
        expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { userId, sessionId: session.id, token: secret.token };
  }

  async function owner() {
    const value = await merchant();
    return { ...value, ...(await member(value.merchantId, "owner")) };
  }

  type Owner = Awaited<ReturnType<typeof owner>>;

  function request(
    merchantId: string,
    token: string,
    method: "GET" | "POST",
    path: string,
    payload?: Record<string, unknown>,
    key: string = randomUUID(),
  ) {
    return api().inject({
      method,
      url: `/v1/merchants/${merchantId}${path}`,
      headers: {
        authorization: `Bearer ${token}`,
        ...(method === "POST" ? { "idempotency-key": key } : {}),
      },
      ...(payload === undefined ? {} : { payload }),
    });
  }

  const as = (value: Owner) => ({
    get: (path: string) => request(value.merchantId, value.token, "GET", path),
    post: (path: string, payload: Record<string, unknown>, key?: string) =>
      request(value.merchantId, value.token, "POST", path, payload, key),
  });

  async function earmark(value: Owner) {
    return withTransaction(db, (trx) =>
      createEarmark(trx, {
        merchant_id: value.merchantId,
        wallet_id: value.walletId,
        amount_minor: 100n,
        name: "Tax reserve",
        actor: system,
      }),
    );
  }

  /** A succeeded Chat run of this owner session whose saved cards propose these rules. */
  async function savedProposal(value: Owner, definitions: MoneyRuleDefinition[]) {
    const chatRunId = randomUUID();
    const run = { merchant_id: value.merchantId, chat_run_id: chatRunId };
    const binding = {
      merchantId: value.merchantId,
      chatRunId,
      userId: value.userId,
      sessionId: value.sessionId,
    };
    const encryption = createChatRunEncryption(encryptor);
    const requestEncrypted = await encryption.encryptRequest(binding, {
      message: "Reserve part of each payment for taxes",
    });
    await withTransaction(db, (trx) =>
      insertChatRun(trx, {
        ...run,
        user_id: value.userId,
        session_id: value.sessionId,
        request_encrypted: requestEncrypted,
      }),
    );
    const claimed = await claimChatRun(db, run);
    if (!claimed?.lease_token) throw new Error("Expected a chat run lease");
    const resultEncrypted = await encryption.encryptResult(binding, {
      reply: "I can reserve part of each captured payment.",
      citations: [],
      actions: definitions.map((definition) => ({
        type: "money_rule_proposal" as const,
        requiresConfirmation: true as const,
        definition,
      })),
    });
    expect(
      await completeChatRun(db, {
        ...run,
        lease_token: claimed.lease_token,
        result_encrypted: resultEncrypted,
      }),
    ).toBe(true);
    return chatRunId;
  }

  function approve(value: Owner, chatRunId: string, actionIndex = 0, key?: string) {
    return as(value).post("/chat/money-rules/enable", { chatRunId, actionIndex }, key);
  }

  /** An owner, an earmark holding 1 MAD and a rule enabled through Chat approval. */
  async function enabledRule() {
    const value = await owner();
    const reserve = await earmark(value);
    const chatRunId = await savedProposal(value, [earmarkRule(reserve.id, value.walletId)]);
    const approvalKey = randomUUID();
    const approval = await approve(value, chatRunId, 0, approvalKey);
    expect(approval.statusCode, approval.body).toBe(200);
    const { ruleId } = EnableChatMoneyRuleResponseSchema.parse(approval.json());
    const rule = await storedRule(ruleId);
    if (!rule.activated_at) throw new Error("Expected an activation time");
    return {
      owner: value,
      earmarkId: reserve.id,
      chatRunId,
      approvalKey,
      ruleId,
      activatedAt: rule.activated_at,
    };
  }

  function storedRule(ruleId: string) {
    return db
      .selectFrom("money_rules")
      .selectAll()
      .where("id", "=", ruleId)
      .executeTakeFirstOrThrow();
  }

  function runs(ruleId: string) {
    return db
      .selectFrom("money_rule_runs")
      .selectAll()
      .where("rule_id", "=", ruleId)
      .orderBy("created_at")
      .execute();
  }

  function audits(merchantId: string) {
    return db
      .selectFrom("audit_logs")
      .select(["actor", "action", "target", "data"])
      .where("merchant_id", "=", merchantId)
      .where("action", "like", "money_rule.%")
      .orderBy("id")
      .execute();
  }

  async function earmarkedMinor(value: Owner, earmarkId: string) {
    const row = await findEarmarkById(db, { merchant_id: value.merchantId, earmark_id: earmarkId });
    return row?.amount_minor;
  }

  /** A stored payment.succeeded event written now, for a payment captured at `capturedAt`. */
  async function paymentEvent(value: Owner, capturedAt: Date | null) {
    const writtenAt = new Date().toISOString();
    const payment = PaymentSchema.parse({
      id: randomUUID(),
      merchantId: value.merchantId,
      walletId: value.walletId,
      paymentLinkId: null,
      status: "succeeded",
      amountMinor: "1000",
      amountRefundedMinor: "0",
      currency: "MAD",
      orderRef: `rules-${randomUUID()}`,
      failureCode: null,
      succeededAt: capturedAt?.toISOString() ?? writtenAt,
      createdAt: capturedAt?.toISOString() ?? writtenAt,
      updatedAt: writtenAt,
      version: 1,
    });
    return withTransaction(db, (trx) =>
      appendOutboxEvent(trx, {
        merchant_id: value.merchantId,
        type: "payment.succeeded",
        source_occurred_at: capturedAt,
        data: { payment },
      }),
    );
  }

  /** The production dispatch and run processors, with the queue recorded instead of sent. */
  function rulesWorker() {
    const sent: ProcessMoneyRuleRunPayload[] = [];
    const warnings: string[] = [];
    const logger: Logger = {
      debug() {},
      info() {},
      warn(_fields, message) {
        warnings.push(message);
      },
      error() {},
    };
    const queue: Pick<JobQueue, "send"> = {
      async send(_job: unknown, payload: unknown) {
        sent.push(payload as ProcessMoneyRuleRunPayload);
        return randomUUID();
      },
    };
    const dispatchHandler = createMoneyRuleDispatchHandler({ db, queue });
    const processor = createMoneyRuleProcessor({ db, executeAction: executePaymentEarmark });

    return {
      sent,
      warnings,
      dispatch: (merchantId: string, sourceEventId: string) =>
        dispatchHandler(
          { version: 1, merchantId, sourceEventId },
          { id: randomUUID(), attempt: 0, signal: new AbortController().signal, logger },
        ),
      process: (job: Pick<ProcessMoneyRuleRunPayload, "merchantId" | "ruleId" | "runId">) =>
        processor.process({ merchant_id: job.merchantId, rule_id: job.ruleId, run_id: job.runId }),
    };
  }

  it("enables saved Chat proposals once with their action reference, rule ID and audit", async () => {
    const value = await owner();
    const reserve = await earmark(value);
    const percentage = earmarkRule(reserve.id, value.walletId);
    const fixed: MoneyRuleDefinition = {
      ...percentage,
      name: "Reserve 5 MAD per payment",
      action: {
        type: "set_earmark",
        earmarkId: reserve.id,
        allocation: { type: "fixed", amountMinor: "500" },
      },
    };
    const chatRunId = await savedProposal(value, [percentage, fixed]);
    const ruleId = chatRuleId(value.merchantId, chatRunId, 0);

    // A retry with a new key resolves to the same derived rule.
    for (let attempt = 0; attempt < 2; attempt++) {
      const approval = await approve(value, chatRunId);
      expect(approval.statusCode, approval.body).toBe(200);
      expect(EnableChatMoneyRuleResponseSchema.parse(approval.json())).toEqual({
        ruleId,
        enabled: true,
      });
    }

    const rule = await storedRule(ruleId);
    expect(rule).toMatchObject({ merchant_id: value.merchantId, enabled: true });
    expect(rule.definition).toEqual(percentage);
    // The activation period starts with the approving insert.
    expect(rule.activated_at).toEqual(rule.created_at);
    expect(await audits(value.merchantId)).toEqual([
      {
        actor: `user:${value.userId}`,
        action: "money_rule.enabled",
        target: `money_rule:${ruleId}`,
        data: { chat_action: { chat_run_id: chatRunId, action_index: 0 } },
      },
    ]);

    const read = await as(value).get(`/money-rules/${ruleId}`);
    expect(read.statusCode, read.body).toBe(200);
    expect(read.headers["cache-control"]).toBe("no-store");
    const { rule: card } = MoneyRuleResponseSchema.parse(read.json());
    expect(card).toEqual({
      ...percentage,
      id: ruleId,
      merchantId: value.merchantId,
      enabled: true,
      activatedAt: rule.activated_at?.toISOString(),
      createdAt: rule.created_at.toISOString(),
      updatedAt: rule.updated_at.toISOString(),
    });

    // A second card from the same run becomes its own rule; the list pages newest first.
    const second = await approve(value, chatRunId, 1);
    expect(second.statusCode, second.body).toBe(200);
    const secondId = chatRuleId(value.merchantId, chatRunId, 1);
    expect(second.json()).toEqual({ ruleId: secondId, enabled: true });

    const first = MoneyRuleListResponseSchema.parse(
      (await as(value).get("/money-rules?limit=1")).json(),
    );
    expect(first.items.map((item) => item.id)).toEqual([secondId]);
    expect(first.nextCursor).toBe(secondId);
    const next = MoneyRuleListResponseSchema.parse(
      (await as(value).get(`/money-rules?limit=1&cursor=${first.nextCursor}`)).json(),
    );
    expect(next).toEqual({ items: [card], nextCursor: null });
  });

  it("ignores a payment captured before approval even when its event is written later", async () => {
    const { owner: value, ruleId, earmarkId } = await enabledRule();
    const worker = rulesWorker();

    const activation = sql<Date>`date_trunc('milliseconds', created_at)
      + interval '1 millisecond' + interval '456 microseconds'`;

    const rule = await db
      .updateTable("money_rules")
      .set({ activated_at: activation, updated_at: activation })
      .where("merchant_id", "=", value.merchantId)
      .where("id", "=", ruleId)
      .returningAll()
      .executeTakeFirstOrThrow();

    expect(rule.activated_at).not.toBeNull();
    const delayed = await paymentEvent(value, rule.activated_at);
    await worker.dispatch(value.merchantId, delayed.id);
    expect(worker.sent).toEqual([]);
    expect(await runs(ruleId)).toEqual([]);

    async function processQueuedEvent(eventId: string) {
      const queued = await db
        .insertInto("money_rule_runs")
        .values({
          merchant_id: value.merchantId,
          rule_id: ruleId,
          source_event_id: eventId,
          definition: { ...(rule.definition as object), version: 1 },
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return worker.process({ merchantId: value.merchantId, ruleId, runId: queued.id });
    }

    expect(await processQueuedEvent(delayed.id)).toMatchObject({
      status: "skipped",
      skipReason: "captured_before_activation",
    });

    // The payment snapshot still carries its receipt-time fallback.
    const undated = await paymentEvent(value, null);
    await worker.dispatch(value.merchantId, undated.id);
    expect(worker.sent).toEqual([]);
    expect(worker.warnings).toEqual(["Payment event has no provider capture time"]);
    expect(await runs(ruleId)).toHaveLength(1);
    expect(await processQueuedEvent(undated.id)).toMatchObject({
      status: "skipped",
      skipReason: "capture_time_unavailable",
    });
    expect(await earmarkedMinor(value, earmarkId)).toBe(100n);
  });

  it("runs a payment captured after approval exactly once", async () => {
    const { owner: value, ruleId, earmarkId, activatedAt } = await enabledRule();
    const worker = rulesWorker();
    const event = await paymentEvent(value, new Date(activatedAt.getTime() + 1));

    // A redelivered dispatch job queues no second run.
    await worker.dispatch(value.merchantId, event.id);
    await worker.dispatch(value.merchantId, event.id);
    expect(worker.sent).toHaveLength(1);
    const [job] = worker.sent;
    if (!job) throw new Error("Expected one queued run");
    expect(job).toMatchObject({ merchantId: value.merchantId, ruleId });

    expect(await worker.process(job)).toMatchObject({
      status: "succeeded",
      result: { type: "earmark_updated", earmarkId, amountMinor: "200" },
    });
    // A redelivered run job finds nothing left to claim.
    expect(await worker.process(job)).toBeUndefined();

    expect(await runs(ruleId)).toMatchObject([{ id: job.runId, source_event_id: event.id }]);
    expect(await earmarkedMinor(value, earmarkId)).toBe(300n);
  });

  it("skips a queued run after the merchant disables the rule, with safe retries", async () => {
    const rule = await enabledRule();
    const { owner: value, ruleId, earmarkId } = rule;
    const worker = rulesWorker();
    const event = await paymentEvent(value, new Date(rule.activatedAt.getTime() + 1));
    await worker.dispatch(value.merchantId, event.id);
    const [job] = worker.sent;
    if (!job) throw new Error("Expected one queued run");
    expect(await runs(ruleId)).toMatchObject([{ status: "queued" }]);

    const key = randomUUID();
    const disabled = await as(value).post(`/money-rules/${ruleId}/disable`, {}, key);
    expect(disabled.statusCode, disabled.body).toBe(200);
    const { rule: card } = MoneyRuleResponseSchema.parse(disabled.json());
    expect(card).toMatchObject({
      id: ruleId,
      enabled: false,
      // The activation time stays on record after the rule stops.
      activatedAt: rule.activatedAt.toISOString(),
    });

    expect(await worker.process(job)).toMatchObject({
      status: "skipped",
      skipReason: "rule_disabled",
    });
    expect(await earmarkedMinor(value, earmarkId)).toBe(100n);

    // The same key replays; a new key reports the current state without another change.
    const replay = await as(value).post(`/money-rules/${ruleId}/disable`, {}, key);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json()).toEqual(disabled.json());
    const retry = await as(value).post(`/money-rules/${ruleId}/disable`, {});
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json()).toEqual(disabled.json());
    expect((await audits(value.merchantId)).map((entry) => entry.action)).toEqual([
      "money_rule.enabled",
      "money_rule.disabled",
    ]);
    expect((await audits(value.merchantId))[1]).toEqual({
      actor: `user:${value.userId}`,
      action: "money_rule.disabled",
      target: `money_rule:${ruleId}`,
      data: {},
    });

    // Later payments queue nothing.
    const later = await paymentEvent(value, new Date());
    await worker.dispatch(value.merchantId, later.id);
    expect(worker.sent).toHaveLength(1);

    // An approval replay returns its saved response, so the card refreshes from the read.
    const approvalReplay = await approve(value, rule.chatRunId, 0, rule.approvalKey);
    expect(approvalReplay.statusCode, approvalReplay.body).toBe(200);
    expect(approvalReplay.json()).toEqual({ ruleId, enabled: true });
    const reapproval = await approve(value, rule.chatRunId);
    expect(reapproval.statusCode, reapproval.body).toBe(409);
    const current = await as(value).get(`/money-rules/${ruleId}`);
    expect(current.statusCode, current.body).toBe(200);
    expect(current.json()).toEqual(disabled.json());
  });

  it("keeps another merchant, API keys and read-only roles from reading or disabling the rule", async () => {
    const { owner: value, ruleId } = await enabledRule();
    const other = await owner();

    // In the other merchant's scope the rule does not exist.
    expect((await as(other).get(`/money-rules/${ruleId}`)).statusCode).toBe(404);
    expect((await as(other).post(`/money-rules/${ruleId}/disable`, {})).statusCode).toBe(404);
    expect((await as(other).get("/money-rules")).json()).toEqual({ items: [], nextCursor: null });

    // Under the rule's merchant, a non-member is refused before any rule lookup.
    const foreign = (method: "GET" | "POST", path: string) =>
      request(value.merchantId, other.token, method, path, method === "POST" ? {} : undefined);
    expect((await foreign("GET", "/money-rules")).statusCode).toBe(404);
    expect((await foreign("GET", `/money-rules/${ruleId}`)).statusCode).toBe(404);
    expect((await foreign("POST", `/money-rules/${ruleId}/disable`)).statusCode).toBe(404);

    // The routes are owner/admin sessions only.
    const generated = hasher.generate("sk");
    await withTransaction(db, (trx) =>
      createApiKey(trx, {
        merchant_id: value.merchantId,
        key_hash: generated.hash,
        prefix: generated.prefix,
        label: "Money rule fixture",
        permissions: ["earmarks:read", "earmarks:write"],
        ttl_seconds: 3600,
      }),
    );
    const apiKey = (method: "GET" | "POST", path: string) =>
      request(value.merchantId, generated.key, method, path, method === "POST" ? {} : undefined);
    expect((await apiKey("GET", "/money-rules")).statusCode).toBe(401);
    expect((await apiKey("POST", `/money-rules/${ruleId}/disable`)).statusCode).toBe(401);
    for (const role of ["developer", "viewer"] as const) {
      const reader = await member(value.merchantId, role);
      expect(
        (await request(value.merchantId, reader.token, "GET", "/money-rules")).statusCode,
      ).toBe(403);
      expect(
        (
          await request(
            value.merchantId,
            reader.token,
            "POST",
            `/money-rules/${ruleId}/disable`,
            {},
          )
        ).statusCode,
      ).toBe(403);
    }

    expect(await storedRule(ruleId)).toMatchObject({ enabled: true });
    expect((await audits(value.merchantId)).map((entry) => entry.action)).toEqual([
      "money_rule.enabled",
    ]);
  });
});
