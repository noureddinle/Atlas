import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { SimulatorConfig } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import {
  createSimulatorPaymentCallback,
  EMPTY_SIMULATOR_FIXTURES,
  SIMULATOR_PROVIDER_CODE,
  type SimulatorFixtureSet,
  simulatorPaymentTransactionReference,
} from "@atlas/gateways";
import {
  importSettlementJob,
  type JobQueue,
  pollPayoutReturnsJob,
  reconcileAccountJob,
  reconcileProviderJob,
} from "@atlas/infra";
import { writeSimulatorFixtures } from "../bootstrap/simulator/index.js";
import { SIMULATOR_DEMO } from "./seed.js";

/** Demo amounts in MAD minor units. */
const AMOUNTS = {
  payment: 150_000n,
  partnerFee: 3_000n,
  toPot: 40_000n,
  fromPot: 10_000n,
  refund: 20_000n,
  payout: 50_000n,
  /** The pot statement under-reports by this much to show a detected difference. */
  potDifference: 1_000n,
};

const SHOP_ORIGIN = "https://shop.simulator.invalid";

interface SimulatorDemoOptions {
  apiUrl: string;
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
  simulator: SimulatorConfig;
  log(message: string): void;
}

interface Resource {
  id: string;
  status: string;
}

interface Balance {
  availableMinor: string;
  pendingMinor: string;
  reservedMinor: string;
}

/** A synthetic RIB with a valid Bank Al-Maghrib key: 97 - ((N × 100) mod 97). */
function syntheticRib(seed: string): string {
  const first22 = `0117800000${seed.slice(-12).padStart(12, "0")}`;
  return `${first22}${(97n - ((BigInt(first22) * 100n) % 97n)).toString().padStart(2, "0")}`;
}

/**
 * Drives the documented demo through Atlas's API, worker, queues and database.
 * It plays the partner side: signed callbacks, settlement reports, a payout return
 * and statements whose balances come from the partner's own arithmetic.
 */
export async function runSimulatorDemo({
  apiUrl,
  db,
  queue,
  simulator,
  log,
}: SimulatorDemoOptions): Promise<void> {
  const run = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const secret = Buffer.from(simulator.SIMULATOR_CALLBACK_SECRET, "hex");
  const merchant = `/v1/merchants/${SIMULATOR_DEMO.merchantId}`;
  let fixtures: SimulatorFixtureSet = EMPTY_SIMULATOR_FIXTURES;
  let token = "";

  async function request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    { auth = true, headers = {} }: { auth?: boolean; headers?: Record<string, string> } = {},
  ): Promise<{ status: number; json: unknown }> {
    const response = await fetch(new URL(path, apiUrl), {
      method,
      headers: {
        ...(auth && token ? { authorization: `Bearer ${token}` } : {}),
        ...(method === "POST"
          ? { "idempotency-key": randomUUID(), "content-type": "application/json" }
          : {}),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  }

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const response = await request(method, path, body);
    if (response.status >= 300) {
      throw new Error(
        `${method} ${path} returned ${response.status}: ${JSON.stringify(response.json)}`,
      );
    }
    return response.json as T;
  }

  async function waitFor<T>(label: string, read: () => Promise<T | undefined>): Promise<T> {
    const stopAt = Date.now() + 120_000;
    for (;;) {
      const value = await read();
      if (value !== undefined) return value;
      if (Date.now() > stopAt) {
        throw new Error(`Timed out waiting for ${label}. Is the worker running?`);
      }
      await delay(500);
    }
  }

  function waitForStatus(label: string, path: string, key: string, status: string) {
    return waitFor(label, async () => {
      const resource = (await call<Record<string, Resource | undefined>>("GET", path))[key];
      return resource?.status === status ? resource : undefined;
    });
  }

  async function available(accountId: string): Promise<bigint> {
    const { balance } = await call<{ balance: Balance }>(
      "GET",
      `${merchant}/accounts/${accountId}/balance`,
    );
    return BigInt(balance.availableMinor);
  }

  async function setFixtures(change: Partial<SimulatorFixtureSet>): Promise<void> {
    fixtures = { ...fixtures, ...change };
    await writeSimulatorFixtures(simulator.SIMULATOR_FIXTURES_FILE, fixtures);
  }

  function enqueued(id: string | null, name: string): void {
    if (id === null) throw new Error(`Failed to enqueue ${name}.`);
  }

  const provider = await db
    .selectFrom("payment_providers")
    .select("id")
    .where("code", "=", SIMULATOR_PROVIDER_CODE)
    .executeTakeFirst();
  if (!provider) throw new Error("Run the simulator seed command first.");
  const paymentProviderId = provider.id;

  ({ token } = await call<{ token: string }>("POST", "/v1/auth/login", {
    email: SIMULATOR_DEMO.ownerEmail,
    password: SIMULATOR_DEMO.ownerPassword,
  }));
  log(`Signed in as ${SIMULATOR_DEMO.ownerEmail}`);

  // 1. Account application approval and Main account opening.
  const mains = await call<{ items: Resource[] }>("GET", `${merchant}/accounts?kind=main`);
  let mainId = mains.items.find((account) => account.status === "active")?.id;
  if (!mainId) {
    const { items } = await call<{ items: Resource[] }>("GET", `${merchant}/accounts/applications`);
    let application = items.find((item) => !["approved", "rejected"].includes(item.status));
    application ??= (
      await call<{ accountApplication: Resource }>("POST", `${merchant}/accounts/applications`, {
        addressLine: "1 Simulator street",
        expectedMonthlyVolumeMinor: "500000",
      })
    ).accountApplication;
    const applicationPath = `${merchant}/accounts/applications/${application.id}`;
    if (application.status === "draft") await call("POST", `${applicationPath}/submit`, {});
    log(`Submitted account application ${application.id}`);
    mainId = await waitFor("the Main account opening", async () => {
      const { accountApplication } = await call<{
        accountApplication: {
          mainAccountOpening: { status: string; mainAccountId: string | null } | null;
        };
      }>("GET", applicationPath);
      const opening = accountApplication.mainAccountOpening;
      return opening?.status === "active" ? (opening.mainAccountId ?? undefined) : undefined;
    });
  }
  const { balance: start } = await call<{ balance: Balance }>(
    "GET",
    `${merchant}/accounts/${mainId}/balance`,
  );
  if (start.pendingMinor !== "0" || start.reservedMinor !== "0") {
    throw new Error("Main has unfinished money movements; let the worker finish and retry.");
  }
  const mainStart = BigInt(start.availableMinor);
  log(`Main account ${mainId} is active with ${mainStart} available`);
  // Funds the partner held before this run: the starting point of its own statement.
  const assets = await db
    .selectFrom("ledger_accounts")
    .innerJoin("account_balances", "account_balances.account_id", "ledger_accounts.id")
    .select((eb) => eb.fn.sum<string | null>("account_balances.balance_minor").as("total"))
    .where("ledger_accounts.payment_provider_id", "=", paymentProviderId)
    .where("ledger_accounts.currency", "=", "MAD")
    .where("ledger_accounts.type", "in", ["safeguarding_asset", "payment_provider_receivable"])
    .executeTakeFirst();
  const partnerStart = BigInt(assets?.total ?? "0");

  // 2. Payment initiation, signed confirmation and settlement.
  const origins = await call<{ items: { origin: string; active: boolean }[] }>(
    "GET",
    `${merchant}/checkout-origins`,
  );
  if (!origins.items.some((origin) => origin.origin === SHOP_ORIGIN && origin.active)) {
    await call("POST", `${merchant}/checkout-origins`, { origin: SHOP_ORIGIN });
  }
  const session = await call<{ checkoutSession: { id: string }; url: string }>(
    "POST",
    `${merchant}/checkout-sessions`,
    {
      walletId: mainId,
      successUrl: `${SHOP_ORIGIN}/success`,
      cancelUrl: `${SHOP_ORIGIN}/cancel`,
      amountMinor: AMOUNTS.payment.toString(),
      currency: "MAD",
    },
  );
  const checkoutToken = new URL(session.url).pathname.split("/").at(-1) ?? "";
  const pay = await request(
    "POST",
    `/v1/public/checkout/${checkoutToken}/pay`,
    {},
    { auth: false },
  );
  if (pay.status !== 200) throw new Error(`Checkout pay returned ${pay.status}`);
  log(`Checkout redirects to ${(pay.json as { redirect: { url: string } }).redirect.url}`);
  const { checkoutSession } = await call<{ checkoutSession: { paymentId: string } }>(
    "GET",
    `${merchant}/checkout-sessions/${session.checkoutSession.id}`,
  );
  const { paymentId } = checkoutSession;
  const paymentPath = `${merchant}/payments/${paymentId}`;
  const { orderRef } = (await call<{ payment: { orderRef: string } }>("GET", paymentPath)).payment;
  const payment = { orderRef, amountMinor: AMOUNTS.payment, currency: "MAD" };
  const callback = createSimulatorPaymentCallback(secret, {
    ...payment,
    status: "succeeded",
    succeededAt: new Date(),
  });
  const callbackPath = `/v1/callbacks/payments/${paymentId}`;
  const unsigned = await request("POST", callbackPath, callback.body, { auth: false });
  log(`Unsigned callback rejected with HTTP ${unsigned.status}`);
  for (const attempt of ["Signed callback", "Duplicate delivery"]) {
    const delivered = await request("POST", callbackPath, callback.body, {
      auth: false,
      headers: callback.headers,
    });
    log(`${attempt} accepted with HTTP ${delivered.status}`);
  }
  await waitForStatus("the payment capture", paymentPath, "payment", "succeeded");
  log(`Payment ${paymentId} succeeded`);

  const settlementReference = `sim-settlement-${run}`;
  const today = new Date().toISOString().slice(0, 10);
  await setFixtures({
    settlements: [
      {
        merchantId: SIMULATOR_DEMO.merchantId,
        paymentProviderId,
        providerReference: settlementReference,
        periodStart: today,
        periodEnd: today,
        settledAt: new Date(),
        lines: [
          {
            paymentId,
            orderRef,
            providerTransactionReference: simulatorPaymentTransactionReference(payment),
            amountMinor: AMOUNTS.payment,
            feeMinor: AMOUNTS.partnerFee,
          },
        ],
      },
    ],
  });
  enqueued(
    await queue.send(importSettlementJob, {
      version: 1,
      merchantId: SIMULATOR_DEMO.merchantId,
      paymentProviderId,
      providerReference: settlementReference,
    }),
    importSettlementJob.name,
  );
  const settled = mainStart + AMOUNTS.payment - AMOUNTS.partnerFee;
  await waitFor("the settlement", async () =>
    (await available(mainId)) === settled ? true : undefined,
  );
  log(`Settlement ${settlementReference} credited Main; ${settled} available`);

  // 3. Pot opening and transfers between Main and the pot.
  const { account: pot } = await call<{ account: Resource }>("POST", `${merchant}/accounts`, {
    mainAccountId: mainId,
    name: `Demo pot ${run}`,
  });
  await waitForStatus("the pot opening", `${merchant}/accounts/${pot.id}`, "account", "active");
  log(`Pot ${pot.id} is active`);
  for (const [source, destination, amount] of [
    [mainId, pot.id, AMOUNTS.toPot],
    [pot.id, mainId, AMOUNTS.fromPot],
  ] as const) {
    const { transfer } = await call<{ transfer: Resource }>("POST", `${merchant}/transfers`, {
      sourceAccountId: source,
      destinationAccountId: destination,
      amountMinor: amount.toString(),
    });
    const path = `${merchant}/transfers/${transfer.id}`;
    await waitForStatus("the transfer", path, "transfer", "succeeded");
    log(`Transfer ${transfer.id} of ${amount} succeeded`);
  }

  // 4. Refund part of the settled payment.
  const { refund } = await call<{ refund: Resource }>("POST", `${merchant}/refunds`, {
    paymentId,
    amountMinor: AMOUNTS.refund.toString(),
    currency: "MAD",
    reason: "requested_by_customer",
  });
  await waitForStatus("the refund", `${merchant}/refunds/${refund.id}`, "refund", "succeeded");
  log(`Refund ${refund.id} of ${AMOUNTS.refund} succeeded`);

  // 5. Recipient confirmation and verification, payout and the payout-return fixture.
  const { recipient } = await call<{ recipient: Resource }>("POST", `${merchant}/recipients`, {
    displayName: `Demo supplier ${run}`,
    holderName: "Simulator Demo Supplier",
    rib: syntheticRib(run),
  });
  const recipientPath = `${merchant}/recipients/${recipient.id}`;
  const { challengeToken } = await call<{ challengeToken: string }>(
    "POST",
    `${recipientPath}/confirmation-challenges`,
    {},
  );
  await call("POST", `${recipientPath}/confirm`, { challengeToken });
  const { verification } = await call<{ verification: Resource }>(
    "POST",
    `${recipientPath}/verifications`,
    { method: "name_check" },
  );
  await waitForStatus(
    "the recipient verification",
    `${recipientPath}/verifications/${verification.id}`,
    "verification",
    "verified",
  );
  log(`Recipient ${recipient.id} confirmed and verified`);

  const quoteQuery = new URLSearchParams({
    sourceAccountId: mainId,
    recipientId: recipient.id,
    amountMinor: AMOUNTS.payout.toString(),
    currency: "MAD",
  });
  const { quote } = await call<{ quote: { feeMinor: string } }>(
    "GET",
    `${merchant}/payouts/quote?${quoteQuery}`,
  );
  const { payout } = await call<{ payout: Resource }>("POST", `${merchant}/payouts`, {
    sourceAccountId: mainId,
    recipientId: recipient.id,
    amountMinor: AMOUNTS.payout.toString(),
    currency: "MAD",
    expectedFeeMinor: quote.feeMinor,
  });
  const payoutPath = `${merchant}/payouts/${payout.id}`;
  await waitForStatus("the payout", payoutPath, "payout", "paid");
  const payoutFee = BigInt(quote.feeMinor);
  log(`Payout ${payout.id} of ${AMOUNTS.payout} paid with Atlas fee ${payoutFee}`);

  const paid = await db
    .selectFrom("payouts")
    .select("provider_transfer_reference")
    .where("id", "=", payout.id)
    .executeTakeFirstOrThrow();
  await setFixtures({
    payoutReturns: [
      {
        merchantId: SIMULATOR_DEMO.merchantId,
        payoutId: payout.id,
        paymentProviderId,
        recipientId: recipient.id,
        amountMinor: AMOUNTS.payout,
        currency: "MAD",
        providerTransferReference: paid.provider_transfer_reference ?? "",
        reasonCode: "bank_returned",
        returnedAt: new Date(),
      },
    ],
  });
  enqueued(await queue.send(pollPayoutReturnsJob, { version: 1 }), pollPayoutReturnsJob.name);
  await waitFor("the payout return", async () => {
    const body = await call<{ payout: { return: unknown } }>("GET", payoutPath);
    return body.payout.return ?? undefined;
  });
  log(`Payout ${payout.id} returned; Atlas keeps its fee`);

  // 6. Provider and per-account reconciliation from the partner's own balances.
  const partnerHeld =
    partnerStart +
    AMOUNTS.payment -
    AMOUNTS.partnerFee -
    AMOUNTS.refund -
    AMOUNTS.payout +
    AMOUNTS.payout;
  const mainHeld =
    settled -
    AMOUNTS.toPot +
    AMOUNTS.fromPot -
    AMOUNTS.refund -
    AMOUNTS.payout -
    payoutFee +
    AMOUNTS.payout;
  const potHeld = AMOUNTS.toPot - AMOUNTS.fromPot;
  const opening = await db
    .selectFrom("main_account_openings")
    .select("provider_account_reference")
    .where("wallet_id", "=", mainId)
    .executeTakeFirstOrThrow();
  const potRow = await db
    .selectFrom("pots")
    .select("provider_pot_reference")
    .where("id", "=", pot.id)
    .executeTakeFirstOrThrow();
  const asOf = new Date();
  const statement = (accountId: string, reference: string | null, reportedMinor: bigint) => ({
    merchantId: SIMULATOR_DEMO.merchantId,
    accountId,
    paymentProviderId,
    currency: "MAD",
    providerAccountReference: reference ?? "",
    statementReference: `sim-statement-${accountId}-${run}`,
    statementAsOf: asOf,
    reportedMinor,
  });
  const accountStatements = [
    statement(mainId, opening.provider_account_reference, mainHeld),
    statement(pot.id, potRow.provider_pot_reference, potHeld - AMOUNTS.potDifference),
  ];
  const providerStatementReference = `sim-provider-statement-${run}`;
  await setFixtures({
    providerStatements: [
      {
        paymentProviderId,
        currency: "MAD",
        statementReference: providerStatementReference,
        statementAsOf: asOf,
        reportedMinor: partnerHeld,
      },
    ],
    accountStatements,
  });
  enqueued(
    await queue.send(reconcileProviderJob, {
      version: 1,
      paymentProviderId,
      currency: "MAD",
      statementReference: providerStatementReference,
      runKey: providerStatementReference,
    }),
    reconcileProviderJob.name,
  );
  for (const item of accountStatements) {
    enqueued(
      await queue.send(reconcileAccountJob, {
        version: 1,
        merchantId: SIMULATOR_DEMO.merchantId,
        accountId: item.accountId,
        statementReference: item.statementReference,
        runKey: item.statementReference,
      }),
      reconcileAccountJob.name,
    );
  }
  const providerRun = await waitFor("the provider reconciliation", () =>
    db
      .selectFrom("reconciliation_runs")
      .select(["difference_minor", "status"])
      .where("run_key", "=", providerStatementReference)
      .executeTakeFirst(),
  );
  log(
    `Provider reconciliation: reported ${partnerHeld}, difference ${providerRun.difference_minor} (${providerRun.status})`,
  );
  for (const item of accountStatements) {
    const result = await waitFor("the account reconciliation", () =>
      db
        .selectFrom("account_reconciliations")
        .select(["difference_minor", "status"])
        .where("run_key", "=", item.statementReference)
        .executeTakeFirst(),
    );
    log(
      `Account ${item.accountId}: reported ${item.reportedMinor}, difference ${result.difference_minor} (${result.status})`,
    );
  }
  log("Demo complete.");
}
