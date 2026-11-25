import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("earmark schema PostgreSQL", () => {
  const name = `earmarks_schema_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const merchantId = randomUUID();
  const otherMerchantId = randomUUID();
  const walletId = randomUUID();
  const otherWalletId = randomUUID();
  let created = false;

  interface EarmarkInput {
    id: string;
    merchant_id: string;
    wallet_id: string;
    currency: string;
    name: string;
    amount_minor: string;
    target_amount_minor: string | null;
    archived_at: string | null;
  }

  interface EarmarkRow
    extends Omit<EarmarkInput, "amount_minor" | "target_amount_minor" | "archived_at"> {
    amount_minor: bigint;
    target_amount_minor: bigint | null;
    archived_at: Date | null;
    created_at: Date;
    updated_at: Date;
  }

  async function insertEarmark(overrides: Partial<EarmarkInput> = {}, executor = db) {
    const input: EarmarkInput = {
      id: randomUUID(),
      merchant_id: merchantId,
      wallet_id: walletId,
      currency: "MAD",
      name: "Taxes",
      amount_minor: "2500",
      target_amount_minor: null,
      archived_at: null,
      ...overrides,
    };
    const result = await sql<EarmarkRow>`
      INSERT INTO public.earmarks
        (id, merchant_id, wallet_id, currency, name, amount_minor, target_amount_minor, archived_at)
      VALUES
        (${input.id}, ${input.merchant_id}, ${input.wallet_id}, ${input.currency},
         ${input.name}, ${input.amount_minor}, ${input.target_amount_minor}, ${input.archived_at})
      RETURNING *
    `.execute(executor);
    const row = result.rows[0];
    if (!row) throw new Error("Expected an earmark fixture");
    return row;
  }

  async function archiveEarmark(row: EarmarkRow) {
    const result = await sql<EarmarkRow>`
      UPDATE public.earmarks SET archived_at = statement_timestamp()
      WHERE id = ${row.id} RETURNING *
    `.execute(db);
    const archived = result.rows[0];
    if (!archived) throw new Error("Expected an archived earmark fixture");
    return archived;
  }

  async function appendEvent(
    row: EarmarkRow,
    eventType: "created" | "updated" | "archived" = "created",
    executor = db,
    eventMerchantId = row.merchant_id,
  ) {
    const result = await sql<{ id: bigint }>`
      INSERT INTO public.earmark_events
        (merchant_id, earmark_id, event_type, actor, name,
         amount_minor, target_amount_minor, archived_at)
      VALUES
        (${eventMerchantId}, ${row.id}, ${eventType}, 'system:api', ${row.name},
         ${row.amount_minor}, ${row.target_amount_minor}, ${row.archived_at})
      RETURNING id
    `.execute(executor);
    const event = result.rows[0];
    if (!event) throw new Error("Expected an earmark history fixture");
    return event;
  }

  async function ledgerCounts() {
    const result = await sql<{ journals: bigint; entries: bigint }>`
      SELECT
        (SELECT count(*) FROM public.ledger_transactions) AS journals,
        (SELECT count(*) FROM public.ledger_entries) AS entries
    `.execute(db);
    return result.rows[0];
  }

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const result = await new Migrator({ db, provider: migrationProvider }).migrateTo(
      "0056_earmarks",
    );
    if (result.error) throw result.error;
    for (const [merchant, wallet] of [
      [merchantId, walletId],
      [otherMerchantId, otherWalletId],
    ] as const) {
      await sql`
        INSERT INTO public.merchants (id, type, status, legal_name, display_name)
        VALUES (${merchant}, 'auto_entrepreneur', 'draft', 'Earmarks fixture', 'Earmarks fixture')
      `.execute(db);
      await sql`
        INSERT INTO public.wallets (id, merchant_id, currency)
        VALUES (${wallet}, ${merchant}, 'MAD')
      `.execute(db);
    }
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

  it.each(["0", "9007199254740993", "9223372036854775807"])(
    "preserves exact BIGINT centimes: %s",
    async (amount) => {
      expect((await insertEarmark({ amount_minor: amount })).amount_minor).toBe(BigInt(amount));
    },
  );

  it.each([
    ["-1", "23514"],
    ["1.5", "22P02"],
    ["1e3", "22P02"],
    ["9223372036854775808", "22003"],
  ])("rejects invalid centimes %s", async (amount, code) => {
    await expect(insertEarmark({ amount_minor: amount })).rejects.toMatchObject({ code });
  });

  it.each(["0", "-1"])("rejects a nonpositive target: %s", async (target) => {
    await expect(insertEarmark({ target_amount_minor: target })).rejects.toMatchObject({
      code: "23514",
    });
  });

  it("allows the allocation to exceed its savings goal", async () => {
    expect(await insertEarmark({ target_amount_minor: "1000" })).toMatchObject({
      amount_minor: 2500n,
      target_amount_minor: 1000n,
    });
  });

  it.each(["", " ", "line\nbreak", "a".repeat(201)])("rejects invalid names %j", async (label) => {
    await expect(insertEarmark({ name: label })).rejects.toMatchObject({ code: "23514" });
  });

  it("rejects another merchant's wallet", async () => {
    await expect(insertEarmark({ wallet_id: otherWalletId })).rejects.toMatchObject({
      code: "23503",
      constraint: "earmarks_wallet_scope_fk",
    });
  });

  it("rejects an unknown wallet", async () => {
    await expect(insertEarmark({ wallet_id: randomUUID() })).rejects.toMatchObject({
      code: "23503",
    });
  });

  it("rejects creation in an archived state", async () => {
    await expect(insertEarmark({ archived_at: new Date().toISOString() })).rejects.toMatchObject({
      code: "23514",
    });
  });

  it.each([
    ["id", randomUUID()],
    ["merchant_id", otherMerchantId],
    ["wallet_id", otherWalletId],
    ["currency", "EUR"],
    ["created_at", "2000-01-01T00:00:00Z"],
  ])("preserves earmark identity: %s", async (field, value) => {
    const row = await insertEarmark();
    await expect(
      sql`UPDATE public.earmarks SET ${sql.ref(field)} = ${value} WHERE id = ${row.id}`.execute(db),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("excludes archived amounts from active allocations and preserves their stored values", async () => {
    const row = await insertEarmark();
    const archived = await archiveEarmark(row);
    expect(archived.amount_minor).toBe(row.amount_minor);
    expect(archived.archived_at).toBeInstanceOf(Date);
    expect(archived.archived_at?.getTime()).toBe(archived.updated_at.getTime());
    const result = await sql<{ amount: bigint }>`
      SELECT coalesce(sum(amount_minor), 0)::bigint AS amount FROM public.earmarks
      WHERE id = ${row.id} AND archived_at IS NULL
    `.execute(db);
    expect(result.rows).toEqual([{ amount: 0n }]);
  });

  it("prevents editing, reactivating or deleting an archived earmark", async () => {
    const row = await archiveEarmark(await insertEarmark());
    for (const query of [
      sql`UPDATE public.earmarks SET amount_minor = 1 WHERE id = ${row.id}`,
      sql`UPDATE public.earmarks SET archived_at = NULL WHERE id = ${row.id}`,
      sql`DELETE FROM public.earmarks WHERE id = ${row.id}`,
    ]) {
      await expect(query.execute(db)).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("prevents deleting an active earmark", async () => {
    const row = await insertEarmark();
    await expect(
      sql`DELETE FROM public.earmarks WHERE id = ${row.id}`.execute(db),
    ).rejects.toMatchObject({
      code: "23514",
    });
  });

  it("prevents history from claiming another merchant's earmark", async () => {
    const row = await insertEarmark();
    await expect(appendEvent(row, "created", db, otherMerchantId)).rejects.toMatchObject({
      code: "23503",
      constraint: "earmark_events_scope_fk",
    });
  });

  it("permits only one creation and archive event per earmark", async () => {
    const row = await insertEarmark();
    await appendEvent(row);
    await expect(appendEvent(row)).rejects.toMatchObject({ code: "23505" });
    const archived = await archiveEarmark(row);
    await appendEvent(archived, "archived");
    await expect(appendEvent(archived, "archived")).rejects.toMatchObject({ code: "23505" });
  });

  it("refuses contradictory archive metadata in history", async () => {
    const row = await insertEarmark();
    await expect(appendEvent(row, "archived")).rejects.toMatchObject({ code: "23514" });
    const archived = await archiveEarmark(row);
    await expect(appendEvent(archived, "updated")).rejects.toMatchObject({ code: "23514" });
  });

  it("keeps recorded history append-only", async () => {
    const row = await insertEarmark();
    const event = await appendEvent(row);
    await expect(
      sql`UPDATE public.earmark_events SET amount_minor = 1 WHERE id = ${event.id}`.execute(db),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      sql`DELETE FROM public.earmark_events WHERE id = ${event.id}`.execute(db),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("rolls back an earmark and its history together", async () => {
    const id = randomUUID();
    const failure = new Error("Synthetic earmark rollback");
    await expect(
      db.transaction().execute(async (trx) => {
        const row = await insertEarmark({ id }, trx);
        await appendEvent(row, "created", trx);
        throw failure;
      }),
    ).rejects.toBe(failure);
    const earmarks = await sql`SELECT id FROM public.earmarks WHERE id = ${id}`.execute(db);
    const events = await sql`SELECT id FROM public.earmark_events WHERE earmark_id = ${id}`.execute(
      db,
    );
    expect(earmarks.rows).toEqual([]);
    expect(events.rows).toEqual([]);
  });

  it("creates, updates and archives allocations without ledger movements", async () => {
    const before = await ledgerCounts();
    expect(before).toBeDefined();
    const row = await insertEarmark();
    await appendEvent(row);
    expect(await ledgerCounts()).toEqual(before);
    const updated = await sql<EarmarkRow>`
      UPDATE public.earmarks SET amount_minor = 5000 WHERE id = ${row.id} RETURNING *
    `.execute(db);
    const current = updated.rows[0];
    if (!current) throw new Error("Expected an updated earmark fixture");
    await appendEvent(current, "updated");
    expect(await ledgerCounts()).toEqual(before);
    const archived = await archiveEarmark(current);
    await appendEvent(archived, "archived");
    expect(await ledgerCounts()).toEqual(before);
  });
});
