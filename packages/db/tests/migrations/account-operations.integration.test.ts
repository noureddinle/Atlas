import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import {
  claimPotForClosing,
  closePot,
  confirmPotClosureRefused,
  withTransaction,
} from "../../src/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

/**
 * Legacy pots, transfers, payouts and destinations written under 0059 keep
 * their identifiers, journals and balances; 0060-0063 only add structure.
 */
describe.skipIf(!adminUrl)("account operations migration PostgreSQL", () => {
  const name = `account_operations_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const ids = {
    merchant: randomUUID(),
    wallet: randomUUID(),
    pot: randomUUID(),
    available: randomUUID(),
    reserved: randomUUID(),
    potAccount: randomUUID(),
    closingPot: randomUUID(),
    closingAccount: randomUUID(),
    fundingJournal: randomUUID(),
    transferIn: randomUUID(),
    transferOut: randomUUID(),
    destination: randomUUID(),
    payout: randomUUID(),
    providerAccount: randomUUID(),
  };
  let created = false;
  let snapshot: string[] = [];

  const ledgerSnapshot = `
    SELECT
      (SELECT string_agg(e.id || ':' || e.transaction_id || ':' || e.account_id || ':' ||
        e.direction || ':' || e.amount_minor, ',' ORDER BY e.id) FROM public.ledger_entries e) AS entries,
      (SELECT string_agg(account_id || ':' || balance_minor, ',' ORDER BY account_id)
        FROM public.account_balances) AS balances,
      (SELECT string_agg(id::text, ',' ORDER BY id) FROM public.pot_transfers) AS transfers,
      (SELECT string_agg(id::text, ',' ORDER BY id) FROM public.payouts) AS payouts`;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const migrated = await new Migrator({ db, provider: migrationProvider }).migrateTo(
      "0059_earmark_pot_conversion",
    );
    if (migrated.error) throw migrated.error;

    // Seed legacy state directly; the 0059 guards were exercised when such rows were written.
    const seed = new Client({ connectionString: url.href });
    await seed.connect();
    try {
      await seed.query("BEGIN");
      await seed.query("SET LOCAL session_replication_role = replica");
      const provider = await seed.query<{ id: number }>(
        `INSERT INTO public.payment_providers (code, name) VALUES ('legacy_partner', 'Legacy')
         RETURNING id`,
      );
      const providerId = provider.rows[0]?.id;
      await seed.query(
        `INSERT INTO public.merchants (id, type, status, legal_name, display_name, rc_number)
         VALUES ($1, 'company', 'approved', 'Legacy SARL', 'Legacy', 'RC-1')`,
        [ids.merchant],
      );
      await seed.query(
        `INSERT INTO public.provider_accounts (id, merchant_id, payment_provider_id, external_merchant_id)
         VALUES ($1, $2, $3, 'legacy-external')`,
        [ids.providerAccount, ids.merchant, providerId],
      );
      await seed.query(
        `INSERT INTO public.wallets (id, merchant_id, payment_provider_id) VALUES ($1, $2, $3)`,
        [ids.wallet, ids.merchant, providerId],
      );
      await seed.query(
        `INSERT INTO public.ledger_accounts (id, code, type, normal_balance, wallet_id) VALUES
           ($1, 'wallet:' || $4::text || ':available', 'merchant_available', 'credit', $4::uuid),
           ($2, 'wallet:' || $4::text || ':reserved', 'merchant_reserved', 'credit', $4::uuid),
           ($3, 'pot:' || $5::text, 'merchant_pot', 'credit', $4::uuid)`,
        [ids.available, ids.reserved, ids.potAccount, ids.wallet, ids.pot],
      );
      await seed.query(
        `INSERT INTO public.account_balances (account_id, balance_minor) VALUES
           ($1, 59800), ($2, 15200), ($3, 25000)`,
        [ids.available, ids.reserved, ids.potAccount],
      );
      await seed.query(
        `INSERT INTO public.ledger_transactions (id, merchant_id, type, idempotency_key, created_by)
         VALUES ($1, $2, 'adjustment', 'legacy-funding', 'system:api')`,
        [ids.fundingJournal, ids.merchant],
      );
      await seed.query(
        `INSERT INTO public.ledger_entries (transaction_id, account_id, direction, amount_minor)
         VALUES ($1, $2, 'credit', 100000)`,
        [ids.fundingJournal, ids.available],
      );
      await seed.query(
        `INSERT INTO public.pots (id, merchant_id, wallet_id, payment_provider_id,
           ledger_account_id, name, status, provider_pot_reference, opening_started_at,
           created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'Taxes', 'active', 'legacy-pot',
           '2026-11-01T00:00:01Z', '2026-11-01T00:00:00Z', '2026-11-01T00:00:02Z')`,
        [ids.pot, ids.merchant, ids.wallet, providerId, ids.potAccount],
      );
      await seed.query(
        `INSERT INTO public.ledger_accounts (id, code, type, normal_balance, wallet_id)
         VALUES ($1, 'pot:' || $2::text, 'merchant_pot', 'credit', $3)`,
        [ids.closingAccount, ids.closingPot, ids.wallet],
      );
      await seed.query(
        `INSERT INTO public.account_balances (account_id, balance_minor) VALUES ($1, 0)`,
        [ids.closingAccount],
      );
      await seed.query(
        `INSERT INTO public.pots (id, merchant_id, wallet_id, payment_provider_id,
           ledger_account_id, name, status, provider_pot_reference, opening_started_at,
           created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'Empty legacy pot', 'active', 'legacy-closing-pot',
           '2026-11-01T00:00:01Z', '2026-11-01T00:00:00Z', '2026-11-01T00:00:02Z')`,
        [ids.closingPot, ids.merchant, ids.wallet, providerId, ids.closingAccount],
      );
      await seed.query(
        `INSERT INTO public.pot_transfers (id, merchant_id, pot_id, wallet_id, payment_provider_id,
           direction, amount_minor, status, idempotency_key, request_hash,
           provider_transfer_reference, reservation_transaction_id, completion_transaction_id,
           started_at, completed_at, created_at, updated_at)
         VALUES
           ($1, $3, $4, $5, $6, 'in', 30000, 'succeeded', 'legacy-in', repeat('a', 64),
            'ptr-in', gen_random_uuid(), gen_random_uuid(), '2026-11-02T00:00:01Z',
            '2026-11-02T00:00:02Z', '2026-11-02T00:00:00Z', '2026-11-02T00:00:02Z'),
           ($2, $3, $4, $5, $6, 'out', 5000, 'pending', 'legacy-out', repeat('b', 64),
            NULL, gen_random_uuid(), NULL, NULL, NULL,
            '2026-11-03T00:00:00Z', '2026-11-03T00:00:00Z')`,
        [ids.transferIn, ids.transferOut, ids.merchant, ids.pot, ids.wallet, providerId],
      );
      await seed.query(
        `INSERT INTO public.accounts (id, merchant_id, holder_name, rib_encrypted, rib_last4)
         VALUES ($1, $2, 'Legacy holder', '\\x01', '0221')`,
        [ids.destination, ids.merchant],
      );
      const verification = await seed.query<{ id: string }>(
        `INSERT INTO public.account_verifications (account_id, merchant_id, payment_provider_id,
           method, status, provider_reference)
         VALUES ($1, $2, $3, 'name_check', 'verified', 'legacy-check') RETURNING id`,
        [ids.destination, ids.merchant, providerId],
      );
      await seed.query(
        `INSERT INTO public.payouts (id, merchant_id, wallet_id, account_id, amount_minor,
           fee_minor, idempotency_key, request_hash, payment_provider_id, provider_account_id,
           account_verification_id, reservation_transaction_id)
         VALUES ($1, $2, $3, $4, 10000, 200, 'legacy-payout', repeat('c', 64), $5, $6, $7,
           gen_random_uuid())`,
        [
          ids.payout,
          ids.merchant,
          ids.wallet,
          ids.destination,
          providerId,
          ids.providerAccount,
          verification.rows[0]?.id,
        ],
      );
      await seed.query(
        `INSERT INTO public.api_keys (merchant_id, prefix, key_hash, permissions, expires_at)
         VALUES ($1, 'sk_legacy', repeat('d', 64),
           ARRAY['payments:read', 'pots:read', 'pots:write']::public.api_key_permission[],
           statement_timestamp() + interval '1 day')`,
        [ids.merchant],
      );
      await seed.query("COMMIT");
      snapshot = Object.values((await seed.query(ledgerSnapshot)).rows[0] ?? {});
    } finally {
      await seed.end();
    }

    const beforeFix = await new Migrator({ db, provider: migrationProvider }).migrateTo(
      "0063_account_reconciliations",
    );
    if (beforeFix.error) throw beforeFix.error;
    // A provider instruction may already be in flight when the fix is deployed.
    await db
      .updateTable("pots")
      .set({ status: "closing" })
      .where("id", "=", ids.closingPot)
      .execute();
    await db
      .updateTable("pots")
      .set({ closing_started_at: sql<Date>`statement_timestamp()` })
      .where("id", "=", ids.closingPot)
      .execute();

    const latest = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    if (latest.error) throw latest.error;
  }, 60_000);

  afterAll(async () => {
    await db.destroy();
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
  }, 30_000);

  it("preserves journals, balances and resource identifiers", async () => {
    const client = new Client({ connectionString: url.href });
    await client.connect();
    try {
      expect(Object.values((await client.query(ledgerSnapshot)).rows[0] ?? {})).toEqual(snapshot);
    } finally {
      await client.end();
    }
  });

  it("derives transfer routes from the recorded direction", async () => {
    const transfers = await db
      .selectFrom("pot_transfers")
      .select(["id", "source_pot_id", "destination_pot_id", "status", "amount_minor"])
      .orderBy("created_at")
      .execute();
    expect(transfers).toEqual([
      {
        id: ids.transferIn,
        source_pot_id: null,
        destination_pot_id: ids.pot,
        status: "succeeded",
        amount_minor: 30_000n,
      },
      {
        id: ids.transferOut,
        source_pot_id: ids.pot,
        destination_pot_id: null,
        status: "pending",
        amount_minor: 5_000n,
      },
    ]);
  });

  it("keeps legacy payout instructions and leaves destinations awaiting confirmation", async () => {
    const payout = await db
      .selectFrom("payouts")
      .select(["id", "source_pot_id", "recipient_id", "recipient_verification_id", "status"])
      .executeTakeFirstOrThrow();
    expect(payout).toMatchObject({
      id: ids.payout,
      source_pot_id: null,
      recipient_id: ids.destination,
      status: "requested",
    });
    expect(payout.recipient_verification_id).not.toBeNull();

    const recipient = await db
      .selectFrom("recipients")
      .select(["id", "display_name", "recipient_status"])
      .executeTakeFirstOrThrow();
    // Legacy ownership verification does not activate a recipient.
    expect(recipient).toEqual({
      id: ids.destination,
      display_name: "Legacy holder",
      recipient_status: "pending_confirmation",
    });
  });

  it("withdraws pot API-key permissions and keeps the others", async () => {
    const key = await db
      .selectFrom("api_keys")
      .select(sql<string[]>`permissions::text[]`.as("permissions"))
      .executeTakeFirstOrThrow();
    expect(key.permissions).toEqual(["payments:read"]);
  });

  it("preserves an in-flight closure key and gives the next attempt a new identity", async () => {
    const target = {
      merchant_id: ids.merchant,
      pot_id: ids.closingPot,
      actor: { kind: "system", name: "api" } as const,
    };
    const legacy = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    expect(legacy.claimed).toBe(false);
    expect(legacy.pot.closure_attempt_id).toBeNull();
    expect(legacy.provider_idempotency_key).toBe(`software:pot:${ids.closingPot}:closing`);

    await withTransaction(db, (trx) =>
      confirmPotClosureRefused(trx, {
        ...target,
        payment_provider_id: legacy.pot.payment_provider_id,
        provider_pot_reference: legacy.pot.provider_pot_reference,
        closure_attempt_id: null,
      }),
    );
    await withTransaction(db, (trx) => closePot(trx, target));
    const next = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    expect(next.claimed).toBe(true);
    expect(next.pot.closure_attempt_id).not.toBeNull();
    expect(next.provider_idempotency_key).not.toBe(legacy.provider_idempotency_key);
    expect(
      (await withTransaction(db, (trx) => claimPotForClosing(trx, target)))
        .provider_idempotency_key,
    ).toBe(next.provider_idempotency_key);
  });
});
