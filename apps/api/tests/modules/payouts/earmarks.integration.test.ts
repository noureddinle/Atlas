import { randomBytes, randomUUID } from "node:crypto";
import { PayoutQuoteResponseSchema, type RequestPayoutBody } from "@atlas/contract";
import {
  createApiKey,
  createEarmark,
  findWalletBalance,
  postLedgerTransaction,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  revokeApiKey,
  updateEarmark,
  withTransaction,
} from "@atlas/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { PayoutsServiceOptions } from "../../../src/modules/payouts/service.js";
import { createPayoutsWriteService } from "../../../src/modules/payouts/writes.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

const adminUrl = process.env.PAYOUTS_TEST_ADMIN_DATABASE_URL;
const actor = { kind: "system", name: "api" } as const;

describe.skipIf(!adminUrl)("payout earmarks with PostgreSQL and service authorization", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "payout_earmarks",
  );
  const { db } = postgres;
  let providerId: number;

  beforeAll(async () => {
    await postgres.start();
    const provider = await db
      .insertInto("payment_providers")
      .values({
        code: `earmarks_${randomUUID().replaceAll("-", "")}`,
        name: "Synthetic earmark payout provider",
        active: true,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    providerId = provider.id;
  }, 30_000);

  afterAll(() => postgres.close(), 30_000);

  async function fixture(earmarked = 7000n) {
    const scope = { merchant_id: randomUUID() };
    await db
      .insertInto("merchants")
      .values({
        id: scope.merchant_id,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Earmark payout fixture",
        display_name: "Earmark payout fixture",
        ae_number: `AE-${scope.merchant_id}`,
      })
      .execute();
    const provisioned = await withTransaction(db, async (trx) => {
      await trx
        .insertInto("provider_accounts")
        .values({
          ...scope,
          payment_provider_id: providerId,
          external_merchant_id: randomUUID(),
          active: true,
        })
        .execute();
      await trx
        .insertInto("merchant_verifications")
        .values({
          ...scope,
          payment_provider_id: providerId,
          method: "provider_kyc",
          provider_reference: randomUUID(),
          status: "verified",
          level: "level_1",
        })
        .execute();
      const wallet = await provisionWallet(trx, {
        ...scope,
        payment_provider_id: providerId,
        currency: "MAD",
      });
      if (!wallet) throw new Error("Expected the fixture wallet");
      const safeguard = await provisionPaymentProviderSafeguardAccount(trx, {
        payment_provider_id: providerId,
        currency: "MAD",
        actor,
      });
      const account = await trx
        .insertInto("accounts")
        .values({
          ...scope,
          holder_name: "Synthetic payout destination",
          rib_encrypted: Buffer.from("synthetic-ciphertext"),
          rib_last4: "0000",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("account_verifications")
        .values({
          ...scope,
          account_id: account.id,
          payment_provider_id: providerId,
          method: "name_check",
          status: "verified",
          provider_reference: randomUUID(),
        })
        .execute();
      await postLedgerTransaction(trx, {
        ...scope,
        type: "adjustment",
        actor,
        idempotency_key: randomUUID(),
        reason: "test.synthetic_opening_balance",
        entries: [
          {
            account_id: safeguard.account.id,
            direction: "debit",
            amount_minor: 10_000n,
            currency: "MAD",
          },
          {
            account_id: wallet.accounts.available.id,
            direction: "credit",
            amount_minor: 10_000n,
            currency: "MAD",
          },
        ],
      });
      return { wallet_id: wallet.wallet.id, account_id: account.id };
    });
    const target = { ...scope, wallet_id: provisioned.wallet_id, currency: "MAD" };
    const earmark = await withTransaction(db, (trx) =>
      createEarmark(trx, {
        ...target,
        actor,
        name: "Taxes",
        amount_minor: earmarked,
        target_amount_minor: 20_000n,
      }),
    );
    const keyHash = randomBytes(32).toString("hex");
    const apiKey = await withTransaction(db, (trx) =>
      createApiKey(trx, {
        ...scope,
        key_hash: keyHash,
        prefix: `sk_${"a".repeat(13)}`,
        label: "Payout fixture",
        permissions: ["payouts:write"],
        ttl_seconds: 3600,
      }),
    );
    if (!apiKey) throw new Error("Expected the fixture API key");
    const context: AuthContext = {
      principal: { kind: "api_key", apiKey, keyHash },
      merchant: { merchantId: scope.merchant_id },
    };
    const quoteFee = vi.fn<PayoutsServiceOptions["quoteFee"]>().mockResolvedValue(20n);
    const enqueueProcessing = vi
      .fn<PayoutsServiceOptions["enqueueProcessing"]>()
      .mockResolvedValue();
    const enqueuePublication = vi
      .fn<PayoutsServiceOptions["enqueuePublication"]>()
      .mockResolvedValue();
    const service = createPayoutsWriteService({
      db,
      quoteFee,
      enqueueProcessing,
      enqueuePublication,
    });
    const body: RequestPayoutBody = {
      walletId: target.wallet_id,
      accountId: provisioned.account_id,
      amountMinor: "4000",
      expectedFeeMinor: "20",
      currency: "MAD",
    };
    return {
      scope,
      target,
      earmark,
      apiKey,
      context,
      service,
      body,
      quoteFee,
      enqueueProcessing,
      enqueuePublication,
    };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;

  async function snapshot(value: Fixture) {
    const { merchant_id } = value.scope;
    return {
      balance: await findWalletBalance(db, value.target),
      earmarks: await db
        .selectFrom("earmarks")
        .selectAll()
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      history: await db
        .selectFrom("earmark_events")
        .selectAll()
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      audits: await db
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      journals: await db
        .selectFrom("ledger_transactions")
        .select("id")
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      entries: await db
        .selectFrom("ledger_entries")
        .innerJoin("ledger_transactions", "ledger_transactions.id", "ledger_entries.transaction_id")
        .select("ledger_entries.id")
        .where("ledger_transactions.merchant_id", "=", merchant_id)
        .orderBy("ledger_entries.id")
        .execute(),
      payouts: await db
        .selectFrom("payouts")
        .select("id")
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      events: await db
        .selectFrom("events")
        .select("id")
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
      idempotency: await db
        .selectFrom("idempotency_keys")
        .select("id")
        .where("merchant_id", "=", merchant_id)
        .orderBy("id")
        .execute(),
    };
  }

  async function pruneCachedResponse(value: Fixture, key: string) {
    // Model removal by the HTTP cache pruner; the retained business payout stays intact.
    await db
      .deleteFrom("idempotency_keys")
      .where("merchant_id", "=", value.scope.merchant_id)
      .where("key", "=", key)
      .execute();
  }

  it("quotes earmarked and free funds without persisting a payout or reduction", async () => {
    const value = await fixture();
    const before = await snapshot(value);
    const quote = await value.service.quote(value.context, {
      walletId: value.body.walletId,
      accountId: value.body.accountId,
      amountMinor: "4000",
      currency: "MAD",
    });
    expect(PayoutQuoteResponseSchema.parse(quote).quote).toEqual({
      amountMinor: "4000",
      feeMinor: "20",
      totalMinor: "4020",
      currency: "MAD",
      earmarkedMinor: "7000",
      freeToPayOutMinor: "3000",
      earmarksOverallocated: false,
    });
    expect(await snapshot(value)).toEqual(before);
    expect(value.enqueueProcessing).not.toHaveBeenCalled();
  });

  it.each(["omitted", "false"])("protects earmarks when release is %s", async (mode) => {
    const value = await fixture();
    const before = await snapshot(value);
    const body = mode === "false" ? { ...value.body, releaseEarmarks: false } : value.body;
    await expect(value.service.request(value.context, body, randomUUID())).rejects.toMatchObject({
      code: "conflict",
      message: "The payout amount plus Atlas fee exceeds the balance available after earmarks.",
    });
    expect(await snapshot(value)).toEqual(before);
    expect(value.enqueueProcessing).not.toHaveBeenCalled();
    expect(value.enqueuePublication).not.toHaveBeenCalled();
  });

  it("reduces only the fee-inclusive shortfall and reserves the total once", async () => {
    const value = await fixture();
    const result = await value.service.request(
      value.context,
      { ...value.body, releaseEarmarks: true },
      randomUUID(),
    );
    expect(result.payout).toMatchObject({
      amountMinor: "4000",
      feeMinor: "20",
      status: "requested",
    });
    const state = await snapshot(value);
    expect(state.balance).toMatchObject({
      available_minor: 5980n,
      reserved_minor: 4020n,
      earmarked_minor: 5980n,
      free_to_pay_out_minor: 0n,
    });
    expect(state.earmarks[0]).toMatchObject({
      amount_minor: 5980n,
      target_amount_minor: 20_000n,
      archived_at: null,
    });
    expect(state.history).toHaveLength(2);
    expect(state.history.at(-1)).toMatchObject({
      actor: `api_key:${value.apiKey.id}`,
      amount_minor: 5980n,
    });
    expect(state.payouts).toHaveLength(1);
    expect(state.events).toHaveLength(1);
    expect(value.enqueueProcessing).toHaveBeenCalledTimes(1);
    expect(value.enqueuePublication).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    "leaves earmarks intact when free funds cover the total, release=%s",
    async (releaseEarmarks) => {
      const value = await fixture();
      await value.service.request(
        value.context,
        { ...value.body, amountMinor: "1000", releaseEarmarks },
        randomUUID(),
      );
      const state = await snapshot(value);
      expect(state.balance).toMatchObject({
        available_minor: 8980n,
        reserved_minor: 1020n,
        earmarked_minor: 7000n,
        free_to_pay_out_minor: 1980n,
      });
      expect(state.history).toHaveLength(1);
    },
  );

  it("requires consent when only the Atlas fee crosses the protected balance", async () => {
    const value = await fixture();
    const body = { ...value.body, amountMinor: "3000" };
    const key = randomUUID();
    await expect(value.service.request(value.context, body, key)).rejects.toMatchObject({
      code: "conflict",
    });
    await value.service.request(value.context, { ...body, releaseEarmarks: true }, key);
    expect(await findWalletBalance(db, value.target)).toMatchObject({
      available_minor: 6980n,
      earmarked_minor: 6980n,
      reserved_minor: 3020n,
    });
  });

  it("keeps the ledger balance limit even with explicit release consent", async () => {
    const value = await fixture();
    const before = await snapshot(value);
    await expect(
      value.service.request(
        value.context,
        { ...value.body, amountMinor: "10000", releaseEarmarks: true },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      code: "conflict",
      message: "Insufficient available wallet balance.",
    });
    expect(await snapshot(value)).toEqual(before);
  });

  it.each(["cached", "pruned"])(
    "replays a %s response without reducing earmarks or enqueueing again",
    async (cache) => {
      const value = await fixture();
      const body = { ...value.body, releaseEarmarks: true };
      const key = randomUUID();
      const first = await value.service.request(value.context, body, key);
      await withTransaction(db, (trx) =>
        updateEarmark(trx, {
          ...value.scope,
          earmark_id: value.earmark.id,
          actor,
          amount_minor: 5900n,
        }),
      );
      if (cache === "pruned") await pruneCachedResponse(value, key);
      value.quoteFee.mockResolvedValue(99n);
      const before = await snapshot(value);
      expect(await value.service.request(value.context, body, key)).toEqual(first);
      const after = await snapshot(value);
      expect(after.earmarks).toEqual(before.earmarks);
      expect(after.history).toEqual(before.history);
      expect(after.balance).toEqual(before.balance);
      expect(after.payouts).toEqual(before.payouts);
      expect(after.events).toEqual(before.events);
      expect(value.quoteFee).toHaveBeenCalledTimes(1);
      expect(value.enqueueProcessing).toHaveBeenCalledTimes(1);
      expect(value.enqueuePublication).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["cached", "pruned"])(
    "rejects changed consent under the same %s idempotency key",
    async (cache) => {
      const value = await fixture();
      const key = randomUUID();
      await value.service.request(value.context, { ...value.body, releaseEarmarks: true }, key);
      if (cache === "pruned") await pruneCachedResponse(value, key);
      const before = await snapshot(value);
      await expect(
        value.service.request(value.context, { ...value.body, releaseEarmarks: false }, key),
      ).rejects.toMatchObject({ code: "idempotency_conflict" });
      expect(await snapshot(value)).toEqual(before);
    },
  );

  it.each(["processing", "publication"])(
    "rolls back releases, reservation and outbox when %s enqueue fails",
    async (stage) => {
      const value = await fixture();
      const failure = new Error("Synthetic queue failure");
      if (stage === "processing") value.enqueueProcessing.mockRejectedValueOnce(failure);
      else value.enqueuePublication.mockRejectedValueOnce(failure);
      const before = await snapshot(value);
      await expect(
        value.service.request(
          value.context,
          { ...value.body, releaseEarmarks: true },
          randomUUID(),
        ),
      ).rejects.toBe(failure);
      expect(await snapshot(value)).toEqual(before);
    },
  );

  it("serializes competing payouts before further earmark reductions", async () => {
    const value = await fixture();
    const body = { ...value.body, amountMinor: "6000", releaseEarmarks: true };
    const results = await Promise.allSettled([
      value.service.request(value.context, body, randomUUID()),
      value.service.request(value.context, body, randomUUID()),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toMatchObject([
      { reason: { code: "conflict" } },
    ]);
    const state = await snapshot(value);
    expect(state.balance).toMatchObject({
      available_minor: 3980n,
      reserved_minor: 6020n,
      earmarked_minor: 3980n,
    });
    expect(state.history).toHaveLength(2);
    expect(state.payouts).toHaveLength(1);
    expect(state.events).toHaveLength(1);
  });

  it("rechecks key authorization before returning a cached release payout", async () => {
    const value = await fixture();
    const body = { ...value.body, releaseEarmarks: true };
    const key = randomUUID();
    await value.service.request(value.context, body, key);
    await withTransaction(db, (trx) =>
      revokeApiKey(trx, { ...value.scope, api_key_id: value.apiKey.id }),
    );
    const before = await snapshot(value);
    await expect(value.service.request(value.context, body, key)).rejects.toMatchObject({
      code: "unauthorized",
    });
    expect(await snapshot(value)).toEqual(before);
  });

  it.each(["true", "false"])(
    "rejects string consent %s before any state change",
    async (releaseEarmarks) => {
      const value = await fixture();
      const before = await snapshot(value);
      const body = { ...value.body, releaseEarmarks } as unknown as RequestPayoutBody;
      await expect(value.service.request(value.context, body, randomUUID())).rejects.toMatchObject({
        code: "validation_error",
      });
      expect(await snapshot(value)).toEqual(before);
    },
  );

  it("keeps overallocated flags accurate while releasing only the payout's used funds", async () => {
    const value = await fixture(15_000n);
    await value.service.request(
      value.context,
      { ...value.body, amountMinor: "1000", releaseEarmarks: true },
      randomUUID(),
    );
    expect(await findWalletBalance(db, value.target)).toMatchObject({
      available_minor: 8980n,
      reserved_minor: 1020n,
      earmarked_minor: 13_980n,
      free_to_pay_out_minor: 0n,
      earmarks_overallocated: true,
    });
  });

  it("requires the confirmed Atlas fee even when earmark release is requested", async () => {
    const value = await fixture();
    value.quoteFee.mockResolvedValue(21n);
    const before = await snapshot(value);
    await expect(
      value.service.request(value.context, { ...value.body, releaseEarmarks: true }, randomUUID()),
    ).rejects.toMatchObject({
      code: "conflict",
      message: "Confirm the current payout fee using a new quote.",
    });
    expect(await snapshot(value)).toEqual(before);
  });
});
