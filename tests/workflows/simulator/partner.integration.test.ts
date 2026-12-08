import { createHmac, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { getConfig, getSimulatorConfig } from "@atlas/config";
import type { PaymentResponse } from "@atlas/contract";
import {
  createDatabase,
  createEarmark,
  findEarmarkById,
  insertMoneyRule,
  withTransaction,
} from "@atlas/db";
import {
  createSimulatorPaymentCallback,
  EMPTY_SIMULATOR_FIXTURES,
  SIMULATOR_HOSTED_ORIGIN,
  type SimulatorFixtureSet,
  simulatorPaymentTransactionReference,
} from "@atlas/gateways";
import {
  importSettlementJob,
  JobQueue,
  type Logger,
  MemoryRateLimiter,
  pollPayoutReturnsJob,
  processPaymentJob,
  processRefundJob,
  reconcileAccountJob,
  reconcileProviderJob,
} from "@atlas/infra";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../../apps/api/src/app/index.js";
import { configureSimulatorIntegrations } from "../../../apps/api/src/bootstrap/simulator.js";
import { createWorkerApp } from "../../../apps/worker/src/app.js";
import {
  configureSimulatorProcessing,
  writeSimulatorFixtures,
} from "../../../apps/worker/src/bootstrap/simulator/index.js";
import type { WorkerProcessingOptions } from "../../../apps/worker/src/bootstrap/types.js";
import { SIMULATOR_DEMO, seedSimulatorDemo } from "../../../apps/worker/src/simulator/seed.js";
import { migrationProvider } from "../../../packages/db/src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

const baseEnv = {
  AI_SERVICE_URL: "http://127.0.0.1:9",
  AI_SERVICE_SECRET: "synthetic-simulator-internal-secret",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  EMAIL_FROM: "Atlas <noreply@simulator.atlas.invalid>",
  FEE_BASIS_POINTS: "200",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
};

/** A synthetic RIB with a valid Bank Al-Maghrib key: 97 - ((N × 100) mod 97). */
function rib(seed: string): string {
  const first22 = `0117800000${seed.padStart(12, "0")}`;
  const key = 97n - ((BigInt(first22) * 100n) % 97n);
  return `${first22}${key.toString().padStart(2, "0")}`;
}

const checkoutConfig = {
  CHECKOUT_PUBLIC_BASE_URL: "https://checkout.simulator.invalid/c/",
  API_PUBLIC_ORIGIN: "https://api.simulator.invalid",
};
const paymentLinksConfig = {
  PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.simulator.invalid/l/",
};

describe.skipIf(!adminUrl)("local partner simulator through the API, worker and job queue", () => {
  const name = `simulator_${randomUUID().replaceAll("-", "")}`;
  const admin = createDatabase({
    DATABASE_URL: adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
  });
  const target = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  target.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: target.href });
  const secret = Buffer.alloc(32, 7);
  const errors: unknown[] = [];
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error(fields, message) {
      errors.push({ message, ...fields });
    },
  };
  const lose = { payout: false, transfer: false };
  let directory = "";
  let fixturesFile = "";
  let fixtures: SimulatorFixtureSet = EMPTY_SIMULATOR_FIXTURES;
  let env: NodeJS.ProcessEnv;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let worker: ReturnType<typeof createWorkerApp>;
  let producer: JobQueue;
  let created = false;
  let token = "";
  let providerId = 0;
  const merchantId = SIMULATOR_DEMO.merchantId;
  const state = {
    mainId: "",
    potId: "",
    paymentId: "",
    orderRef: "",
    recipientId: "",
    failingRecipientId: "",
    payoutId: "",
    payoutFee: 0n,
  };

  async function setFixtures(change: Partial<SimulatorFixtureSet>) {
    fixtures = { ...fixtures, ...change };
    await writeSimulatorFixtures(fixturesFile, fixtures);
  }

  async function call<T = Record<string, unknown>>(
    method: "GET" | "POST",
    url: string,
    options: { body?: unknown; status?: number; key?: string; auth?: boolean } = {},
  ): Promise<T> {
    const response = await app.inject({
      method,
      url,
      headers: {
        ...(options.auth === false ? {} : { authorization: `Bearer ${token}` }),
        ...(method === "POST" ? { "idempotency-key": options.key ?? randomUUID() } : {}),
      },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
    expect(response.statusCode, response.body).toBe(
      options.status ?? (method === "POST" ? 201 : 200),
    );
    return response.json() as T;
  }

  async function eventually<T>(read: () => Promise<T | undefined>, timeoutMs = 45_000): Promise<T> {
    const stopAt = Date.now() + timeoutMs;
    for (;;) {
      const value = await read();
      if (value !== undefined) return value;
      if (Date.now() > stopAt)
        throw new Error(`Timed out; worker errors: ${JSON.stringify(errors)}`);
      await delay(250);
    }
  }

  const m = (path: string) => `/v1/merchants/${merchantId}${path}`;

  async function balance(accountId: string) {
    const body = await call<{ balance: Record<string, string> }>(
      "GET",
      m(`/accounts/${accountId}/balance`),
    );
    return body.balance;
  }

  async function journals(type: string) {
    const row = await db
      .selectFrom("ledger_transactions")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("merchant_id", "=", merchantId)
      .where("type", "=", type as never)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  beforeAll(async () => {
    await sql.raw(`CREATE DATABASE "${name}" WITH TEMPLATE template0`).execute(admin);
    created = true;
    const migrated = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    expect(migrated.error).toBeUndefined();
    directory = await mkdtemp(join(tmpdir(), "atlas-simulator-"));
    fixturesFile = join(directory, "fixtures.json");
    env = {
      ...baseEnv,
      DATABASE_URL: target.href,
      ACCOUNT_ONBOARDING_PROVIDER_CODE: "simulator",
      SIMULATOR_CALLBACK_SECRET: secret.toString("hex"),
      SIMULATOR_FIXTURES_FILE: fixturesFile,
    };
    const config = getConfig(env);

    // The seed is idempotent: a second run changes nothing.
    const seeded = await seedSimulatorDemo(db);
    expect(await seedSimulatorDemo(db)).toEqual(seeded);
    providerId = seeded.paymentProviderId;

    const configureIntegrations = configureSimulatorIntegrations(config, env);
    const configureProcessing = configureSimulatorProcessing(env);
    if (!configureIntegrations || !configureProcessing) throw new Error("Simulator disabled");

    app = await buildApp({
      config,
      db,
      logger: false,
      authRateLimiter: new MemoryRateLimiter({ rule: { capacity: 1000, refillPerSecond: 1000 } }),
      checkoutConfig,
      paymentLinksConfig,
      configureIntegrations,
    });

    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    worker = createWorkerApp({
      config: { ...config, PORT: Number(new URL(address).port) },
      logger,
      emailTransport: { send: async () => randomUUID() },
      configureProcessing(runtime) {
        const options = configureProcessing(runtime);
        const payouts = options.payouts as NonNullable<WorkerProcessingOptions["payouts"]>;
        const transfers = options.potTransfers as NonNullable<
          WorkerProcessingOptions["potTransfers"]
        >;
        // Lost responses: the partner accepted, but Atlas never saw the result.
        return {
          ...options,
          payouts: {
            ...payouts,
            async submitPayout(claim, signal) {
              const result = await payouts.submitPayout(claim, signal);
              if (lose.payout) {
                lose.payout = false;
                throw new Error("Synthetic lost payout response");
              }
              return result;
            },
          },
          potTransfers: {
            ...transfers,
            async submitPotTransfer(claim, signal) {
              const result = await transfers.submitPotTransfer(claim, signal);
              if (lose.transfer) {
                lose.transfer = false;
                throw new Error("Synthetic lost transfer response");
              }
              return result;
            },
          },
        };
      },
    });
    await worker.start();

    producer = new JobQueue({
      connectionString: target.href,
      role: "producer",
      jobs: [
        importSettlementJob,
        reconcileProviderJob,
        reconcileAccountJob,
        pollPayoutReturnsJob,
        processPaymentJob,
        processRefundJob,
      ],
    });
    await producer.start();
  }, 60_000);

  afterAll(async () => {
    try {
      await producer?.stop();
      await worker?.stop();
      await app?.close();
      await db.destroy();
      if (directory) await rm(directory, { recursive: true, force: true });
    } finally {
      try {
        if (created) await sql.raw(`DROP DATABASE "${name}" WITH (FORCE)`).execute(admin);
      } finally {
        await admin.destroy();
      }
    }
  }, 30_000);

  it("leaves simulator processing disabled for regular startup and in production", () => {
    const regular = { ...baseEnv, DATABASE_URL: target.href };
    expect(configureSimulatorProcessing(regular)).toBeUndefined();
    expect(configureSimulatorIntegrations(getConfig(regular), regular)).toBeUndefined();
    expect(getSimulatorConfig({ ...regular, ACCOUNT_ONBOARDING_PROVIDER_CODE: "other" })).toBe(
      undefined,
    );
    expect(() => getSimulatorConfig({ ...env, NODE_ENV: "production" })).toThrow(/production/);
    expect(() => getSimulatorConfig({ ...env, SIMULATOR_CALLBACK_SECRET: "short" })).toThrow();
  });

  it("opens an active Main account at zero from an approved application", async () => {
    const login = await call<{ token: string }>("POST", "/v1/auth/login", {
      auth: false,
      status: 200,
      body: { email: SIMULATOR_DEMO.ownerEmail, password: SIMULATOR_DEMO.ownerPassword },
    });
    token = login.token;
    const { accountApplication } = await call<{ accountApplication: { id: string } }>(
      "POST",
      m("/accounts/applications"),
      { body: { addressLine: "1 Simulator street", expectedMonthlyVolumeMinor: "500000" } },
    );
    await call("POST", m(`/accounts/applications/${accountApplication.id}/submit`), {
      body: {},
      status: 200,
    });
    const opening = await eventually(async () => {
      const body = await call<{
        accountApplication: {
          status: string;
          mainAccountOpening: { status: string; mainAccountId: string | null } | null;
        };
      }>("GET", m(`/accounts/applications/${accountApplication.id}`));
      const current = body.accountApplication;
      return current.status === "approved" && current.mainAccountOpening?.status === "active"
        ? current.mainAccountOpening
        : undefined;
    });
    state.mainId = opening.mainAccountId as string;
    expect(await balance(state.mainId)).toEqual({
      availableMinor: "0",
      pendingMinor: "0",
      reservedMinor: "0",
    });
  });

  it("captures a checkout payment through signed callbacks only", async () => {
    await call("POST", m("/checkout-origins"), {
      body: { origin: "https://shop.simulator.invalid" },
    });
    const session = await call<{ checkoutSession: { id: string }; url: string }>(
      "POST",
      m("/checkout-sessions"),
      {
        body: {
          walletId: state.mainId,
          successUrl: "https://shop.simulator.invalid/success",
          cancelUrl: "https://shop.simulator.invalid/cancel",
          amountMinor: "150000",
          currency: "MAD",
        },
      },
    );
    const checkoutToken = session.url.split("/").at(-1) as string;
    const pay = await call<{ redirect: { method: string; url: string } }>(
      "POST",
      `/v1/public/checkout/${checkoutToken}/pay`,
      { auth: false, status: 200, body: {} },
    );
    expect(pay.redirect.method).toBe("GET");
    expect(new URL(pay.redirect.url).origin).toBe(SIMULATOR_HOSTED_ORIGIN);
    const { checkoutSession } = await call<{ checkoutSession: { paymentId: string } }>(
      "GET",
      m(`/checkout-sessions/${session.checkoutSession.id}`),
    );
    state.paymentId = checkoutSession.paymentId;
    const payment = await db
      .selectFrom("payments")
      .select(["order_ref", "payment_provider_id"])
      .where("id", "=", state.paymentId)
      .executeTakeFirstOrThrow();
    expect(payment.payment_provider_id).toBe(providerId);
    state.orderRef = payment.order_ref;

    const recoveryJobId = await producer.send(processPaymentJob, {
      version: 1,
      merchantId,
      paymentId: state.paymentId,
    });
    if (!recoveryJobId) throw new Error("Expected a checkout recovery job");
    await eventually(async () => {
      const [job] = await producer.boss.findJobs(processPaymentJob.name, { id: recoveryJobId });
      return job?.state === "completed" ? job : undefined;
    });
    const pending = await call<PaymentResponse>("GET", m(`/payments/${state.paymentId}`));
    expect(pending.payment.status).toBe("pending");

    const callbackUrl = `/v1/callbacks/payments/${state.paymentId}`;
    const facts = { orderRef: state.orderRef, amountMinor: 150_000n, currency: "MAD" };
    const signed = createSimulatorPaymentCallback(secret, { ...facts, status: "succeeded" });
    const post = (body: string, headers: Record<string, string>) =>
      app.inject({ method: "POST", url: callbackUrl, payload: body, headers });

    // Unsigned or wrongly signed bodies are rejected before parsing.
    expect((await post(signed.body, { "content-type": "application/json" })).statusCode).toBe(401);
    expect(
      (
        await post(signed.body, {
          ...signed.headers,
          "x-simulator-signature": `v1=${"0".repeat(64)}`,
        })
      ).statusCode,
    ).toBe(401);
    // A signed capture whose reference is not bound to this order and amount is invalid.
    const rebound = JSON.stringify({
      ...JSON.parse(signed.body),
      transactionReference: simulatorPaymentTransactionReference({ ...facts, amountMinor: 1n }),
    });
    const reboundSignature = `v1=${createHmac("sha256", secret).update(rebound).digest("hex")}`;
    expect(
      (await post(rebound, { ...signed.headers, "x-simulator-signature": reboundSignature }))
        .statusCode,
    ).toBe(400);

    // Duplicate delivery is accepted but processed once.
    expect((await post(signed.body, signed.headers)).statusCode).toBe(202);
    expect((await post(signed.body, signed.headers)).statusCode).toBe(202);
    await eventually(async () => {
      const row = await db
        .selectFrom("payments")
        .select("status")
        .where("id", "=", state.paymentId)
        .executeTakeFirstOrThrow();
      return row.status === "succeeded" ? row : undefined;
    });
    expect(await journals("payment_captured")).toBe(1);
    expect(await balance(state.mainId)).toMatchObject({ pendingMinor: "150000" });
  });

  it("settles the capture from an explicit report once", async () => {
    const providerReference = "sim-settlement-0001";
    await setFixtures({
      settlements: [
        {
          merchantId,
          paymentProviderId: providerId,
          providerReference,
          periodStart: "2026-12-01",
          periodEnd: "2026-12-07",
          settledAt: new Date(),
          lines: [
            {
              paymentId: state.paymentId,
              orderRef: state.orderRef,
              providerTransactionReference: simulatorPaymentTransactionReference({
                orderRef: state.orderRef,
                amountMinor: 150_000n,
                currency: "MAD",
              }),
              amountMinor: 150_000n,
              feeMinor: 3_000n,
            },
          ],
        },
      ],
    });
    const payload = {
      version: 1 as const,
      merchantId,
      paymentProviderId: providerId,
      providerReference,
    };
    await producer.send(importSettlementJob, payload);
    await eventually(async () => {
      const current = await balance(state.mainId);
      return current.availableMinor === "147000" ? current : undefined;
    });
    // Duplicate delivery replays the recorded settlement.
    await producer.send(importSettlementJob, payload);
    await delay(1_500);
    expect(await journals("payment_settled")).toBe(1);
    expect(await balance(state.mainId)).toEqual({
      availableMinor: "147000",
      pendingMinor: "0",
      reservedMinor: "0",
    });
  });

  it("opens a pot and moves money between Main and the pot through retries", async () => {
    const { account } = await call<{ account: { id: string } }>("POST", m("/accounts"), {
      body: { mainAccountId: state.mainId, name: "Taxes" },
    });
    state.potId = account.id;
    await eventually(async () => {
      const body = await call<{ account: { status: string } }>(
        "GET",
        m(`/accounts/${state.potId}`),
      );
      return body.account.status === "active" ? body : undefined;
    });

    async function transfer(sourceAccountId: string, destinationAccountId: string, amount: string) {
      const { transfer } = await call<{ transfer: { id: string } }>("POST", m("/transfers"), {
        body: { sourceAccountId, destinationAccountId, amountMinor: amount },
      });
      await eventually(async () => {
        const body = await call<{ transfer: { status: string } }>(
          "GET",
          m(`/transfers/${transfer.id}`),
        );
        return body.transfer.status === "succeeded" ? body : undefined;
      }, 90_000);
    }

    lose.transfer = true;
    await transfer(state.mainId, state.potId, "40000");
    expect(lose.transfer).toBe(false);
    await transfer(state.potId, state.mainId, "10000");
    expect(await journals("pot_transfer")).toBe(2);
    expect(await balance(state.mainId)).toMatchObject({ availableMinor: "117000" });
    expect(await balance(state.potId)).toMatchObject({ availableMinor: "30000" });
  }, 120_000);

  it("refunds part of the settled payment once despite duplicate delivery", async () => {
    const { refund } = await call<{ refund: { id: string } }>("POST", m("/refunds"), {
      body: {
        paymentId: state.paymentId,
        amountMinor: "20000",
        currency: "MAD",
        reason: "requested_by_customer",
      },
    });
    await eventually(async () => {
      const body = await call<{ refund: { status: string } }>("GET", m(`/refunds/${refund.id}`));
      return body.refund.status === "succeeded" ? body : undefined;
    });
    await producer.send(processRefundJob, { version: 1, merchantId, refundId: refund.id });
    await delay(1_500);
    expect(await journals("refund")).toBe(1);
    expect(await balance(state.mainId)).toMatchObject({ availableMinor: "97000" });
  });

  it("confirms and verifies recipients through the normal paths", async () => {
    async function recipient(label: string, seed: string) {
      const { recipient } = await call<{ recipient: { id: string } }>("POST", m("/recipients"), {
        body: { displayName: label, holderName: "Simulator Demo SARL", rib: rib(seed) },
      });
      const challenge = await call<{ challengeToken: string }>(
        "POST",
        m(`/recipients/${recipient.id}/confirmation-challenges`),
        { body: {} },
      );
      const confirmed = await call<{ recipient: { status: string } }>(
        "POST",
        m(`/recipients/${recipient.id}/confirm`),
        { body: { challengeToken: challenge.challengeToken }, status: 200 },
      );
      expect(confirmed.recipient.status).toBe("active");
      return recipient.id;
    }
    state.recipientId = await recipient("Supplier", "1");
    state.failingRecipientId = await recipient("Closed supplier", "2");

    const { verification } = await call<{ verification: { id: string } }>(
      "POST",
      m(`/recipients/${state.recipientId}/verifications`),
      { body: { method: "name_check" } },
    );
    await eventually(async () => {
      const body = await call<{ verification: { status: string } }>(
        "GET",
        m(`/recipients/${state.recipientId}/verifications/${verification.id}`),
      );
      return body.verification.status === "verified" ? body : undefined;
    });
  });

  it("pays out one destination with the Atlas fee once despite a lost response", async () => {
    const query = new URLSearchParams({
      sourceAccountId: state.mainId,
      recipientId: state.recipientId,
      amountMinor: "50000",
      currency: "MAD",
    });
    const { quote } = await call<{ quote: { feeMinor: string } }>(
      "GET",
      m(`/payouts/quote?${query}`),
    );
    // FEE_BASIS_POINTS=200: Atlas's existing policy, not a simulator fee.
    expect(quote.feeMinor).toBe("1000");
    state.payoutFee = BigInt(quote.feeMinor);
    lose.payout = true;
    const { payout } = await call<{ payout: { id: string } }>("POST", m("/payouts"), {
      body: {
        sourceAccountId: state.mainId,
        recipientId: state.recipientId,
        amountMinor: "50000",
        currency: "MAD",
        expectedFeeMinor: quote.feeMinor,
      },
    });
    state.payoutId = payout.id;
    const paid = await eventually(async () => {
      const body = await call<{ payout: { status: string; feeMinor: string } }>(
        "GET",
        m(`/payouts/${payout.id}`),
      );
      return body.payout.status === "paid" ? body.payout : undefined;
    }, 90_000);
    expect(lose.payout).toBe(false);
    expect(paid.feeMinor).toBe("1000");
    expect(await journals("payout_paid")).toBe(1);
    expect(await balance(state.mainId)).toMatchObject({
      availableMinor: "46000",
      reservedMinor: "0",
    });
  }, 120_000);

  it("fails a payout definitively for the chosen destination fixture", async () => {
    await setFixtures({
      payoutFailures: [{ recipientId: state.failingRecipientId, failureCode: "account_closed" }],
    });
    const { payout } = await call<{ payout: { id: string } }>("POST", m("/payouts"), {
      body: {
        sourceAccountId: state.mainId,
        recipientId: state.failingRecipientId,
        amountMinor: "1000",
        currency: "MAD",
        expectedFeeMinor: "20",
      },
    });
    await eventually(async () => {
      const body = await call<{ payout: { status: string } }>("GET", m(`/payouts/${payout.id}`));
      return body.payout.status === "failed" ? body : undefined;
    });
    expect(await journals("payout_paid")).toBe(1);
    expect(await balance(state.mainId)).toMatchObject({
      availableMinor: "46000",
      reservedMinor: "0",
    });
  });

  it("records the explicit payout-return fixture once", async () => {
    const stored = await db
      .selectFrom("payouts")
      .select(["provider_transfer_reference"])
      .where("id", "=", state.payoutId)
      .executeTakeFirstOrThrow();
    await setFixtures({
      payoutReturns: [
        {
          merchantId,
          payoutId: state.payoutId,
          paymentProviderId: providerId,
          recipientId: state.recipientId,
          amountMinor: 50_000n,
          currency: "MAD",
          providerTransferReference: stored.provider_transfer_reference as string,
          reasonCode: "bank_returned",
          returnedAt: new Date(),
        },
      ],
    });
    await producer.send(pollPayoutReturnsJob, { version: 1 });
    const returned = await eventually(async () => {
      const body = await call<{ payout: { return: { amountMinor: string } | null } }>(
        "GET",
        m(`/payouts/${state.payoutId}`),
      );
      return body.payout.return ?? undefined;
    });
    expect(returned.amountMinor).toBe("50000");
    await producer.send(pollPayoutReturnsJob, { version: 1 });
    await delay(1_500);
    expect(await journals("payout_returned")).toBe(1);
    // Atlas retains its original payout fee on a return.
    expect(await balance(state.mainId)).toMatchObject({ availableMinor: "96000" });
  });

  it("reconciles provider and account statements against their own expected balances", async () => {
    const asOf = new Date();
    const opening = await db
      .selectFrom("main_account_openings")
      .select("provider_account_reference")
      .where("wallet_id", "=", state.mainId)
      .executeTakeFirstOrThrow();
    const pot = await db
      .selectFrom("pots")
      .select("provider_pot_reference")
      .where("id", "=", state.potId)
      .executeTakeFirstOrThrow();
    // Partner-side arithmetic, independent of Atlas's ledger:
    // 150000 captured - 3000 partner fee - 20000 refund - 50000 payout + 50000 return.
    const partnerHeld = 127_000n;
    const mainExpected = 147_000n - 40_000n + 10_000n - 20_000n - 50_000n - 1_000n + 50_000n;
    const account = (accountId: string, reference: string, reportedMinor: bigint, ref: string) => ({
      merchantId,
      accountId,
      paymentProviderId: providerId,
      currency: "MAD",
      providerAccountReference: reference,
      statementReference: ref,
      statementAsOf: asOf,
      reportedMinor,
    });
    await setFixtures({
      providerStatements: [
        {
          paymentProviderId: providerId,
          currency: "MAD",
          statementReference: "sim-provider-statement-0001",
          statementAsOf: asOf,
          reportedMinor: partnerHeld,
        },
      ],
      accountStatements: [
        account(
          state.mainId,
          opening.provider_account_reference as string,
          mainExpected,
          "sim-main-0001",
        ),
        // The partner reports 1,000 less on the pot than the 30,000 Atlas holds.
        account(state.potId, pot.provider_pot_reference as string, 29_000n, "sim-pot-0001"),
      ],
    });
    await producer.send(reconcileProviderJob, {
      version: 1,
      paymentProviderId: providerId,
      currency: "MAD",
      statementReference: "sim-provider-statement-0001",
      runKey: "sim-run-provider-0001",
    });
    for (const [accountId, statementReference] of [
      [state.mainId, "sim-main-0001"],
      [state.potId, "sim-pot-0001"],
    ] as const) {
      await producer.send(reconcileAccountJob, {
        version: 1,
        merchantId,
        accountId,
        statementReference,
        runKey: `run-${statementReference}`,
      });
    }

    const run = await eventually(() =>
      db
        .selectFrom("reconciliation_runs")
        .selectAll()
        .where("run_key", "=", "sim-run-provider-0001")
        .executeTakeFirst(),
    );
    expect(run).toMatchObject({ provider_reported_minor: partnerHeld });
    const accounts = await eventually(async () => {
      const rows = await db
        .selectFrom("account_reconciliations")
        .selectAll()
        .where("merchant_id", "=", merchantId)
        .execute();
      return rows.length === 2 ? rows : undefined;
    });
    const byAccount = Object.fromEntries(accounts.map((row) => [row.pot_id ?? row.wallet_id, row]));
    expect(byAccount[state.mainId]).toMatchObject({
      provider_reported_minor: mainExpected,
      difference_minor: "0",
    });
    expect(byAccount[state.potId]).toMatchObject({
      provider_reported_minor: 29_000n,
      difference_minor: "-1000",
    });
    expect(run).toMatchObject({ difference_minor: 0n });
    // The only failed attempts were the two synthetic lost responses, each retried once.
    expect(errors).toEqual([
      expect.objectContaining({ job: "process-pot-transfer", attempt: 0 }),
      expect.objectContaining({ job: "process-payout", attempt: 0 }),
    ]);
  }, 60_000);

  it("refuses simulator callbacks on a regular API without the simulator", async () => {
    const regular = await buildApp({
      config: getConfig({ ...baseEnv, DATABASE_URL: target.href }),
      db,
      logger: false,
      checkoutConfig,
      paymentLinksConfig,
    });
    try {
      const signed = createSimulatorPaymentCallback(secret, {
        orderRef: state.orderRef,
        amountMinor: 150_000n,
        currency: "MAD",
        status: "succeeded",
      });
      const response = await regular.inject({
        method: "POST",
        url: `/v1/callbacks/payments/${state.paymentId}`,
        payload: signed.body,
        headers: signed.headers,
      });
      expect(response.statusCode).toBe(503);
    } finally {
      await regular.close();
    }
  });

  it("dispatches one earmark update after a signed payment callback and its replays", async () => {
    const ruleId = randomUUID();
    const earmark = await withTransaction(db, async (trx) => {
      const earmark = await createEarmark(trx, {
        merchant_id: merchantId,
        wallet_id: state.mainId,
        amount_minor: 100n,
        name: "Tax reserve",
        actor: { kind: "system", name: "api" },
      });

      await insertMoneyRule(trx, {
        merchant_id: merchantId,
        rule_id: ruleId,
        definition: {
          name: "Reserve 20% of captured payments",
          trigger: { type: "payment.succeeded", walletId: state.mainId },
          action: {
            type: "set_earmark",
            earmarkId: earmark.id,
            allocation: { type: "percentage", basisPoints: 2000 },
          },
          dailyAmountCapMinor: null,
        },
      });

      await trx
        .updateTable("money_rules")
        .set({ enabled: true })
        .where("id", "=", ruleId)
        .where("merchant_id", "=", merchantId)
        .executeTakeFirstOrThrow();

      return earmark;
    });

    const before = await balance(state.mainId);
    const body = { walletId: state.mainId, amountMinor: "1000", currency: "MAD" };
    const key = randomUUID();
    const created = await call<PaymentResponse>("POST", m("/payments"), { body, key });
    const replay = await call<PaymentResponse>("POST", m("/payments"), { body, key });
    expect(replay.payment.id).toBe(created.payment.id);

    const captured = await eventually(async () => {
      const { payment } = await call<PaymentResponse>("GET", m(`/payments/${created.payment.id}`));
      return payment.status === "succeeded" ? payment : undefined;
    });
    const journal = await db
      .selectFrom("ledger_transactions")
      .select("id")
      .where("payment_id", "=", captured.id)
      .where("type", "=", "payment_captured")
      .execute();
    expect(journal).toHaveLength(1);
    const payment = await db
      .selectFrom("payments")
      .select("order_ref")
      .where("id", "=", captured.id)
      .executeTakeFirstOrThrow();

    const signed = createSimulatorPaymentCallback(secret, {
      orderRef: payment.order_ref,
      amountMinor: 1000n,
      currency: "MAD",
      status: "succeeded",
    });

    for (let delivery = 0; delivery < 2; delivery++) {
      const response = await app.inject({
        method: "POST",
        url: `/v1/callbacks/payments/${captured.id}`,
        payload: signed.body,
        headers: signed.headers,
      });
      expect(response.statusCode, response.body).toBe(202);
    }

    const run = await eventually(async () => {
      const result = await db
        .selectFrom("money_rule_runs")
        .selectAll()
        .where("rule_id", "=", ruleId)
        .where("merchant_id", "=", merchantId)
        .executeTakeFirst();

      return result?.status === "queued" || result?.status === "running" ? undefined : result;
    });

    expect(run).toMatchObject({
      status: "succeeded",
      result: { type: "earmark_updated", earmarkId: earmark.id, amountMinor: "200" },
    });

    const event = await db
      .selectFrom("events")
      .select(["type", "data"])
      .where("merchant_id", "=", merchantId)
      .where("id", "=", run.source_event_id)
      .executeTakeFirstOrThrow();

    expect(event).toMatchObject({
      type: "payment.succeeded",
      data: { payment: { id: captured.id } },
    });

    expect(
      await db.selectFrom("money_rule_runs").select("id").where("rule_id", "=", ruleId).execute(),
    ).toHaveLength(1);

    expect(
      await findEarmarkById(db, {
        merchant_id: merchantId,
        earmark_id: earmark.id,
      }),
    ).toMatchObject({ amount_minor: 300n });

    const after = await balance(state.mainId);
    expect(after.availableMinor).toBe(before.availableMinor);
    expect(after.pendingMinor).toBe((BigInt(before.pendingMinor ?? "0") + 1000n).toString());
  }, 60_000);
});
