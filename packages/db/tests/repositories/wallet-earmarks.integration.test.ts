import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveEarmark,
  createDatabase,
  createEarmark,
  findPlatformLedgerAccount,
  findWalletBalance,
  lockWalletById,
  postLedgerTransaction,
  type WalletTarget,
  withTransaction,
} from "../../src/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";
import { ensureWalletLedgerAccounts } from "../../src/repositories/ledger-accounts/provisioning.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const actor = { kind: "system", name: "api" } as const;

describe.skipIf(!adminUrl)("wallet earmark projection PostgreSQL", () => {
  const name = `wallet_earmarks_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const result = await new Migrator({ db, provider: migrationProvider }).migrateTo(
      "0056_earmarks",
    );
    if (result.error) throw result.error;
  }, 30_000);

  afterAll(async () => {
    try {
      await db.destroy();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${name}"`);
      } finally {
        await admin.end();
      }
    }
  });

  async function fixture(
    available = 10_000n,
    pending = 500n,
    reserved = 700n,
  ): Promise<WalletTarget> {
    const target = { merchant_id: randomUUID(), wallet_id: randomUUID(), currency: "MAD" };
    await db
      .insertInto("merchants")
      .values({
        id: target.merchant_id,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Wallet earmarks fixture",
        display_name: "Wallet earmarks fixture",
        ae_number: `AE-${target.merchant_id}`,
      })
      .execute();
    await db
      .insertInto("wallets")
      .values({
        id: target.wallet_id,
        merchant_id: target.merchant_id,
        currency: "MAD",
        status: "active",
      })
      .execute();

    await withTransaction(db, async (trx) => {
      const wallet = await lockWalletById(trx, target);
      if (!wallet) throw new Error("Expected a wallet fixture");
      const accounts = await ensureWalletLedgerAccounts(trx, wallet);
      const counter = await findPlatformLedgerAccount(trx, {
        currency: "MAD",
        account_type: "adjustments",
      });
      if (!counter) throw new Error("Expected the platform adjustment account");
      const buckets = [
        { account: accounts.available, amount: available },
        { account: accounts.pending, amount: pending },
        { account: accounts.reserved, amount: reserved },
      ];
      const total = available + pending + reserved;
      if (total > 0n) {
        // Synthetic fixture funding uses the normal balanced posting path.
        await postLedgerTransaction(trx, {
          merchant_id: target.merchant_id,
          type: "adjustment",
          idempotency_key: `wallet-earmarks-fixture:${target.wallet_id}`,
          actor,
          reason: "wallet_earmarks.fixture",
          entries: [
            { account_id: counter.id, direction: "debit", amount_minor: total, currency: "MAD" },
            ...buckets.flatMap(({ account, amount }) =>
              amount === 0n
                ? []
                : [
                    {
                      account_id: account.id,
                      direction: "credit" as const,
                      amount_minor: amount,
                      currency: "MAD",
                    },
                  ],
            ),
          ],
        });
      }
    });
    return target;
  }

  function earmark(target: WalletTarget, amount_minor: bigint) {
    return withTransaction(db, (trx) =>
      createEarmark(trx, {
        merchant_id: target.merchant_id,
        wallet_id: target.wallet_id,
        actor,
        name: "Taxes",
        amount_minor,
      }),
    );
  }

  async function ledgerCounts() {
    const result = await sql<{ journals: bigint; entries: bigint }>`
      SELECT
        (SELECT count(*) FROM public.ledger_transactions) AS journals,
        (SELECT count(*) FROM public.ledger_entries) AS entries
    `.execute(db);
    return result.rows[0];
  }

  it("reports all existing balances and unallocated available funds", async () => {
    const target = await fixture();
    expect(await findWalletBalance(db, target)).toMatchObject({
      available_minor: 10_000n,
      pending_minor: 500n,
      reserved_minor: 700n,
      earmarked_minor: 0n,
      free_to_pay_out_minor: 10_000n,
      earmarks_overallocated: false,
    });
  });

  it("subtracts only active earmarks from available funds", async () => {
    const target = await fixture();
    await earmark(target, 2500n);
    await earmark(target, 1000n);
    const balance = await findWalletBalance(db, target);
    expect(balance).toMatchObject({
      available_minor: 10_000n,
      pending_minor: 500n,
      reserved_minor: 700n,
      earmarked_minor: 3500n,
      free_to_pay_out_minor: 6500n,
      earmarks_overallocated: false,
    });
    expect(balance).not.toHaveProperty("earmarked_minor_text");
  });

  it.each([
    [10_000n, false],
    [12_000n, true],
  ] as const)(
    "clamps free funds for %s earmarked centimes and flags excess precisely",
    async (amount, overallocated) => {
      const target = await fixture();
      await earmark(target, amount);
      expect(await findWalletBalance(db, target)).toMatchObject({
        available_minor: 10_000n,
        earmarked_minor: amount,
        free_to_pay_out_minor: 0n,
        earmarks_overallocated: overallocated,
      });
    },
  );

  it("frees an archived allocation without changing ledger balances or history", async () => {
    const target = await fixture();
    const before = await ledgerCounts();
    const allocation = await earmark(target, 2500n);
    expect((await findWalletBalance(db, target))?.free_to_pay_out_minor).toBe(7500n);
    await withTransaction(db, (trx) =>
      archiveEarmark(trx, { merchant_id: target.merchant_id, earmark_id: allocation.id, actor }),
    );
    expect(await findWalletBalance(db, target)).toMatchObject({
      available_minor: 10_000n,
      pending_minor: 500n,
      reserved_minor: 700n,
      earmarked_minor: 0n,
      free_to_pay_out_minor: 10_000n,
      earmarks_overallocated: false,
    });
    expect(await ledgerCounts()).toEqual(before);
  });

  it("isolates balances and allocations by merchant and wallet", async () => {
    const target = await fixture();
    const other = await fixture();
    await earmark(target, 1000n);
    await earmark(other, 8000n);
    expect(await findWalletBalance(db, target)).toMatchObject({
      earmarked_minor: 1000n,
      free_to_pay_out_minor: 9000n,
    });
    expect(
      await findWalletBalance(db, { ...target, merchant_id: other.merchant_id }),
    ).toBeUndefined();
    expect(await findWalletBalance(db, { ...target, wallet_id: randomUUID() })).toBeUndefined();
    expect(await findWalletBalance(db, { ...target, currency: "EUR" })).toBeUndefined();
  });

  it("preserves centime differences above Number.MAX_SAFE_INTEGER", async () => {
    const target = await fixture(9007199254741003n, 0n, 0n);
    await earmark(target, 9007199254740993n);
    expect(await findWalletBalance(db, target)).toMatchObject({
      available_minor: 9007199254741003n,
      earmarked_minor: 9007199254740993n,
      free_to_pay_out_minor: 10n,
      earmarks_overallocated: false,
    });
  });

  it("keeps allocation sums above the BIGINT column range exact", async () => {
    const target = await fixture();
    const amount = 9223372036854775807n;
    await earmark(target, amount);
    await earmark(target, amount);
    expect(await findWalletBalance(db, target)).toMatchObject({
      available_minor: 10_000n,
      earmarked_minor: amount * 2n,
      free_to_pay_out_minor: 0n,
      earmarks_overallocated: true,
    });
  });

  it("reports a provisioned empty wallet as zero while keeping a missing wallet absent", async () => {
    const target = await fixture(0n, 0n, 0n);
    expect(await findWalletBalance(db, target)).toMatchObject({
      available_minor: 0n,
      pending_minor: 0n,
      reserved_minor: 0n,
      earmarked_minor: 0n,
      free_to_pay_out_minor: 0n,
      earmarks_overallocated: false,
    });
    expect(await findWalletBalance(db, { ...target, wallet_id: randomUUID() })).toBeUndefined();
  });

  it("reads caller-transaction allocations and excludes them after rollback", async () => {
    const target = await fixture();
    const failure = new Error("Synthetic wallet projection rollback");
    await expect(
      withTransaction(db, async (trx) => {
        await createEarmark(trx, {
          merchant_id: target.merchant_id,
          wallet_id: target.wallet_id,
          actor,
          name: "Taxes",
          amount_minor: 2500n,
        });
        expect(await findWalletBalance(trx, target)).toMatchObject({
          earmarked_minor: 2500n,
          free_to_pay_out_minor: 7500n,
        });
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(await findWalletBalance(db, target)).toMatchObject({
      earmarked_minor: 0n,
      free_to_pay_out_minor: 10_000n,
    });
  });
});
