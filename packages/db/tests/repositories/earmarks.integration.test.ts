import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveEarmark,
  type CreateEarmarkInput,
  createDatabase,
  createEarmark,
  type EarmarkWalletTarget,
  findEarmarkById,
  findWalletEarmarkedAmount,
  listEarmarks,
  updateEarmark,
  withTransaction,
} from "../../src/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const actor = { kind: "system", name: "api" } as const;

describe.skipIf(!adminUrl)("earmark repository PostgreSQL", () => {
  const name = `earmarks_repository_${randomUUID().replaceAll("-", "")}`;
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

  async function fixture(status: "approved" | "draft" | "suspended" | "rejected" = "approved") {
    const merchant_id = randomUUID();
    const wallet_id = randomUUID();
    await db
      .insertInto("merchants")
      .values({
        id: merchant_id,
        type: "auto_entrepreneur",
        status,
        legal_name: "Earmarks fixture",
        display_name: "Earmarks fixture",
        ae_number: `AE-${merchant_id}`,
      })
      .execute();
    await db
      .insertInto("wallets")
      .values({ id: wallet_id, merchant_id, currency: "MAD", status: "active" })
      .execute();
    return { merchant_id, wallet_id };
  }

  function makeEarmark(
    scope: EarmarkWalletTarget,
    overrides: Partial<
      Pick<CreateEarmarkInput, "name" | "amount_minor" | "target_amount_minor" | "request_id">
    > = {},
  ) {
    return withTransaction(db, (trx) =>
      createEarmark(trx, { ...scope, actor, name: "Taxes", amount_minor: 2500n, ...overrides }),
    );
  }

  async function trail(merchantId: string, earmarkId: string) {
    const events = await db
      .selectFrom("earmark_events")
      .select(["event_type", "actor", "name", "amount_minor", "target_amount_minor", "archived_at"])
      .where("merchant_id", "=", merchantId)
      .where("earmark_id", "=", earmarkId)
      .orderBy("id")
      .execute();
    const audits = await db
      .selectFrom("audit_logs")
      .select(["action", "actor", "target", "data"])
      .where("merchant_id", "=", merchantId)
      .where("target", "=", `earmark:${earmarkId}`)
      .orderBy("id")
      .execute();
    return { events, audits };
  }

  async function ledgerCounts() {
    const result = await sql<{ journals: bigint; entries: bigint }>`
      SELECT
        (SELECT count(*) FROM public.ledger_transactions) AS journals,
        (SELECT count(*) FROM public.ledger_entries) AS entries
    `.execute(db);
    return result.rows[0];
  }

  it("creates a normalized allocation with its snapshot and attributed audit", async () => {
    const scope = await fixture();
    const request_id = randomUUID();
    const row = await makeEarmark(scope, {
      name: " Taxes ",
      target_amount_minor: 10_000n,
      request_id,
    });
    expect(row).toMatchObject({
      ...scope,
      currency: "MAD",
      name: "Taxes",
      amount_minor: 2500n,
      target_amount_minor: 10_000n,
      archived_at: null,
    });
    expect(await trail(scope.merchant_id, row.id)).toEqual({
      events: [
        {
          event_type: "created",
          actor: "system:api",
          name: "Taxes",
          amount_minor: 2500n,
          target_amount_minor: 10_000n,
          archived_at: null,
        },
      ],
      audits: [
        {
          action: "earmark.created",
          actor: "system:api",
          target: `earmark:${row.id}`,
          data: { request_id },
        },
      ],
    });
  });

  it("clears a target without changing omitted allocation fields", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope, { target_amount_minor: 10_000n });
    const updated = await withTransaction(db, (trx) =>
      updateEarmark(trx, {
        merchant_id: scope.merchant_id,
        earmark_id: row.id,
        actor,
        target_amount_minor: null,
      }),
    );
    expect(updated).toMatchObject({
      name: row.name,
      amount_minor: row.amount_minor,
      target_amount_minor: null,
    });
    const history = await trail(scope.merchant_id, row.id);
    expect(history.events.map((event) => event.event_type)).toEqual(["created", "updated"]);
    expect(history.audits.map((audit) => audit.action)).toEqual([
      "earmark.created",
      "earmark.updated",
    ]);
  });

  it("keeps timestamps and history unchanged for a normalized no-op update", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    const before = await trail(scope.merchant_id, row.id);
    const updated = await withTransaction(db, (trx) =>
      updateEarmark(trx, {
        merchant_id: scope.merchant_id,
        earmark_id: row.id,
        actor,
        name: " Taxes ",
        amount_minor: row.amount_minor,
        target_amount_minor: null,
      }),
    );
    expect(updated).toEqual(row);
    expect(await trail(scope.merchant_id, row.id)).toEqual(before);
  });

  it("serializes concurrent identical updates into one effective change", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    const results = await Promise.all(
      [1, 2].map(() =>
        withTransaction(db, (trx) =>
          updateEarmark(trx, {
            merchant_id: scope.merchant_id,
            earmark_id: row.id,
            actor,
            amount_minor: 6000n,
          }),
        ),
      ),
    );
    expect(results[0]).toEqual(results[1]);
    expect(results[0]?.amount_minor).toBe(6000n);
    const history = await trail(scope.merchant_id, row.id);
    expect(history.events.map((event) => event.event_type)).toEqual(["created", "updated"]);
    expect(history.audits).toHaveLength(2);
  });

  it("serializes concurrent archives without duplicate history or audit entries", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    const results = await Promise.all(
      [1, 2].map(() =>
        withTransaction(db, (trx) =>
          archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: row.id, actor }),
        ),
      ),
    );
    expect(results[0]).toEqual(results[1]);
    expect(results[0]?.archived_at).toBeInstanceOf(Date);
    expect(results[0]?.amount_minor).toBe(row.amount_minor);
    const history = await trail(scope.merchant_id, row.id);
    expect(history.events.map((event) => event.event_type)).toEqual(["created", "archived"]);
    expect(history.audits.map((audit) => audit.action)).toEqual([
      "earmark.created",
      "earmark.archived",
    ]);
    expect(await findWalletEarmarkedAmount(db, scope)).toBe(0n);
  });

  it("refuses an actual change to an archived allocation", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    await withTransaction(db, (trx) =>
      archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: row.id, actor }),
    );
    const before = await trail(scope.merchant_id, row.id);
    await expect(
      withTransaction(db, (trx) =>
        updateEarmark(trx, {
          merchant_id: scope.merchant_id,
          earmark_id: row.id,
          actor,
          amount_minor: 1n,
        }),
      ),
    ).rejects.toMatchObject({ code: "earmark_archived" });
    expect(await trail(scope.merchant_id, row.id)).toEqual(before);
  });

  it("refuses cross-merchant reads, writes, wallet binding and totals", async () => {
    const scope = await fixture();
    const other = await fixture();
    const row = await makeEarmark(scope);
    const target = { merchant_id: other.merchant_id, earmark_id: row.id };
    expect(await findEarmarkById(db, target)).toBeUndefined();
    expect(await listEarmarks(db, { merchant_id: other.merchant_id })).toEqual({
      items: [],
      next_cursor: null,
    });
    expect(
      await findWalletEarmarkedAmount(db, {
        merchant_id: other.merchant_id,
        wallet_id: scope.wallet_id,
      }),
    ).toBeUndefined();
    await expect(
      makeEarmark({ merchant_id: other.merchant_id, wallet_id: scope.wallet_id }),
    ).rejects.toMatchObject({ code: "wallet_not_found" });
    await expect(
      withTransaction(db, (trx) => updateEarmark(trx, { ...target, actor, amount_minor: 1n })),
    ).rejects.toMatchObject({ code: "earmark_not_found" });
    await expect(
      withTransaction(db, (trx) => archiveEarmark(trx, { ...target, actor })),
    ).rejects.toMatchObject({ code: "earmark_not_found" });
    expect(
      await findEarmarkById(db, { merchant_id: scope.merchant_id, earmark_id: row.id }),
    ).toEqual(row);
  });

  it("paginates within the merchant even when the preceding cursor is archived", async () => {
    const scope = await fixture();
    const other = await fixture();
    const rows = [];
    for (let index = 0; index < 4; index++) rows.push(await makeEarmark(scope));
    const foreign = await makeEarmark(other);
    const ids = rows
      .map((row) => row.id)
      .sort()
      .reverse();
    const first = await listEarmarks(db, { ...scope, archived: false, limit: 2 });
    expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 2));
    const cursor = first.next_cursor;
    if (!cursor) throw new Error("Expected a second page");
    await withTransaction(db, (trx) =>
      archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: cursor, actor }),
    );
    const second = await listEarmarks(db, {
      ...scope,
      archived: false,
      limit: 2,
      after_earmark_id: cursor,
    });
    expect(second.items.map((row) => row.id)).toEqual(ids.slice(2));
    expect(second.next_cursor).toBeNull();
    expect(await listEarmarks(db, { ...scope, after_earmark_id: foreign.id })).toEqual({
      items: [],
      next_cursor: null,
    });
    expect(
      await listEarmarks(db, { merchant_id: scope.merchant_id, wallet_id: other.wallet_id }),
    ).toEqual({ items: [], next_cursor: null });
  });

  it("distinguishes an empty wallet from a missing wallet and sums above BIGINT exactly", async () => {
    const scope = await fixture();
    expect(await findWalletEarmarkedAmount(db, scope)).toBe(0n);
    expect(
      await findWalletEarmarkedAmount(db, { ...scope, wallet_id: randomUUID() }),
    ).toBeUndefined();
    const amount = 9223372036854775807n;
    const first = await makeEarmark(scope, { amount_minor: amount });
    await makeEarmark(scope, { amount_minor: amount });
    expect(await findWalletEarmarkedAmount(db, scope)).toBe(amount * 2n);
    await withTransaction(db, (trx) =>
      archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: first.id, actor }),
    );
    expect(await findWalletEarmarkedAmount(db, scope)).toBe(amount);
  });

  it.each(["draft", "suspended", "rejected"] as const)(
    "refuses creation for a %s merchant",
    async (status) => {
      const scope = await fixture(status);
      await expect(makeEarmark(scope)).rejects.toMatchObject({ code: "merchant_not_eligible" });
      expect(
        await db
          .selectFrom("earmarks")
          .select("id")
          .where("merchant_id", "=", scope.merchant_id)
          .execute(),
      ).toEqual([]);
    },
  );

  it("refuses changes on a frozen wallet while allowing its allocations to be archived", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    await db
      .updateTable("wallets")
      .set({ status: "frozen", frozen_reason: "synthetic_test" })
      .where("id", "=", scope.wallet_id)
      .execute();
    await expect(makeEarmark(scope)).rejects.toMatchObject({ code: "wallet_not_eligible" });
    await expect(
      withTransaction(db, (trx) =>
        updateEarmark(trx, {
          merchant_id: scope.merchant_id,
          earmark_id: row.id,
          actor,
          amount_minor: 1n,
        }),
      ),
    ).rejects.toMatchObject({ code: "wallet_not_eligible" });
    expect(
      (
        await withTransaction(db, (trx) =>
          archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: row.id, actor }),
        )
      ).archived_at,
    ).toBeInstanceOf(Date);
  });

  it.each([0.5, 2500, "2500", -1n, 9223372036854775808n])(
    "refuses invalid repository amount %s before persistence",
    async (amount) => {
      const scope = await fixture();
      await expect(makeEarmark(scope, { amount_minor: amount as never })).rejects.toBeInstanceOf(
        RangeError,
      );
      expect(await findWalletEarmarkedAmount(db, scope)).toBe(0n);
    },
  );

  it.each([0n, -1n, 9223372036854775808n])("refuses invalid savings target %s", async (target) => {
    const scope = await fixture();
    await expect(makeEarmark(scope, { target_amount_minor: target })).rejects.toBeInstanceOf(
      RangeError,
    );
  });

  it("refuses empty updates without adding history", async () => {
    const scope = await fixture();
    const row = await makeEarmark(scope);
    const before = await trail(scope.merchant_id, row.id);
    await expect(
      withTransaction(db, (trx) =>
        updateEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: row.id, actor }),
      ),
    ).rejects.toBeInstanceOf(RangeError);
    expect(await trail(scope.merchant_id, row.id)).toEqual(before);
  });

  it("rolls back state, history and audit when the caller transaction fails", async () => {
    const scope = await fixture();
    const failure = new Error("Synthetic caller rollback");
    await expect(
      withTransaction(db, async (trx) => {
        await createEarmark(trx, { ...scope, actor, name: "Taxes", amount_minor: 2500n });
        throw failure;
      }),
    ).rejects.toBe(failure);
    for (const table of ["earmarks", "earmark_events", "audit_logs"] as const) {
      expect(
        await db
          .selectFrom(table)
          .select("id")
          .where("merchant_id", "=", scope.merchant_id)
          .execute(),
      ).toEqual([]);
    }
  });

  it("rolls back the allocation and snapshot if audit insertion fails", async () => {
    const scope = await fixture();
    await sql`
      ALTER TABLE public.audit_logs ADD CONSTRAINT earmark_audit_failure_fixture
      CHECK (action <> 'earmark.created') NOT VALID
    `.execute(db);
    try {
      await expect(makeEarmark(scope)).rejects.toMatchObject({
        code: "23514",
        constraint: "earmark_audit_failure_fixture",
      });
      for (const table of ["earmarks", "earmark_events", "audit_logs"] as const) {
        expect(
          await db
            .selectFrom(table)
            .select("id")
            .where("merchant_id", "=", scope.merchant_id)
            .execute(),
        ).toEqual([]);
      }
    } finally {
      await sql`ALTER TABLE public.audit_logs DROP CONSTRAINT earmark_audit_failure_fixture`.execute(
        db,
      );
    }
  });

  it("creates, changes and archives bookkeeping without ledger movements", async () => {
    const scope = await fixture();
    const before = await ledgerCounts();
    expect(before).toBeDefined();
    const row = await makeEarmark(scope);
    expect(await ledgerCounts()).toEqual(before);
    await withTransaction(db, (trx) =>
      updateEarmark(trx, {
        merchant_id: scope.merchant_id,
        earmark_id: row.id,
        actor,
        amount_minor: 0n,
      }),
    );
    expect(await ledgerCounts()).toEqual(before);
    await withTransaction(db, (trx) =>
      archiveEarmark(trx, { merchant_id: scope.merchant_id, earmark_id: row.id, actor }),
    );
    expect(await ledgerCounts()).toEqual(before);
    const history = await trail(scope.merchant_id, row.id);
    expect(history.events.map((event) => event.event_type)).toEqual([
      "created",
      "updated",
      "archived",
    ]);
    expect(history.audits).toHaveLength(3);
  });
});
