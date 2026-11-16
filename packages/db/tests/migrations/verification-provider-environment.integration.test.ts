import { randomUUID } from "node:crypto";
import { UNKNOWN_KYB_FACTS } from "@software/contract";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

// Only this fixture's unique child database is changed; requires CREATEDB.
const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const migrationName = "0046_verification_provider_environment";

interface LegacyDecision {
  id: string;
  verification_id: string;
  merchant_id: string;
  mode: "test" | "live";
  policy_snapshot: unknown;
  policy_hash: string;
  facts_snapshot: unknown;
  created_at: Date;
  sequence_number: bigint;
}

describe.skipIf(!adminUrl)("verification provider environment migration PostgreSQL", () => {
  const name = `verification_env_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const legacy: LegacyDecision[] = [];
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;

    const previous = await migrator.migrateTo("0045_kyb_decisions");
    expect(previous.error).toBeUndefined();

    const merchant = await sql<{ id: string }>`
      INSERT INTO public.merchants (type, legal_name, display_name)
      VALUES ('company', 'Synthetic verification fixture', 'Synthetic verification fixture')
      RETURNING id
    `.execute(db);
    const merchantId = merchant.rows[0]?.id;
    if (!merchantId) throw new Error("Merchant fixture was not created");

    for (const mode of ["test", "live"] as const) {
      const verification = await sql<{ id: string; version: number }>`
        INSERT INTO public.verification_cases
          (merchant_id, mode, kind, provider_code, status)
        VALUES (${merchantId}, ${mode}::public.env_mode, 'kyb', 'mock', 'completed')
        RETURNING id, version
      `.execute(db);
      const verificationCase = verification.rows[0];
      if (!verificationCase) throw new Error("Verification fixture was not created");

      const snapshot = {
        policyVersion: "legacy-fixture-v1",
        mode,
        allowedCountries: ["MA"],
        prohibitedActivities: [],
        lowRiskActivities: ["sandbox_low_risk"],
      };
      const inserted = await sql<LegacyDecision>`
        INSERT INTO public.kyb_decisions (
          verification_id, merchant_id, mode, source_version, decision,
          reasons, facts_snapshot, ruleset_version, policy_version, policy_snapshot
        ) VALUES (
          ${verificationCase.id}, ${merchantId}, ${mode}::public.env_mode,
          ${verificationCase.version}, 'action_required', '["missing_information"]'::jsonb,
          ${JSON.stringify(UNKNOWN_KYB_FACTS)}::jsonb, 'fixture-rules-v1',
          'legacy-fixture-v1', ${JSON.stringify(snapshot)}::jsonb
        ) RETURNING id, verification_id, merchant_id, mode, policy_snapshot, policy_hash,
          facts_snapshot, created_at, sequence_number
      `.execute(db);
      const decision = inserted.rows[0];
      if (!decision) throw new Error("Decision fixture was not created");
      legacy.push(decision);
    }

    const applied = await migrator.migrateTo(migrationName);
    expect(applied.error).toBeUndefined();
    expect(applied.results).toEqual([{ migrationName, direction: "Up", status: "Success" }]);
  }, 30_000);

  afterAll(async () => {
    try {
      await db.destroy();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      } finally {
        await admin.end();
      }
    }
  });

  function fixture() {
    const decision = legacy[0];
    if (!decision) throw new Error("Legacy fixture is unavailable");
    return decision;
  }

  async function insertDecision(environment: string, snapshotEnvironment = environment) {
    const previous = fixture();
    const policy = {
      policyVersion: "provider-fixture-v2",
      providerEnvironment: snapshotEnvironment,
      allowedCountries: ["MA"],
      prohibitedActivities: [],
      lowRiskActivities: ["sandbox_low_risk"],
    };
    return sql`
      INSERT INTO public.kyb_decisions (
        verification_id, merchant_id, provider_environment, source_version,
        decision, reasons, facts_snapshot, ruleset_version, policy_version, policy_snapshot
      ) VALUES (
        ${previous.verification_id}, ${previous.merchant_id}, ${environment}, 0,
        'action_required', '["missing_information"]'::jsonb,
        ${JSON.stringify(UNKNOWN_KYB_FACTS)}::jsonb, 'fixture-rules-v2',
        'provider-fixture-v2', ${JSON.stringify(policy)}::jsonb
      ) RETURNING id
    `.execute(db);
  }

  it("replaces payment mode with provider provenance on cases and decisions", async () => {
    const columns = await sql<{ table_name: string; column_name: string }>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('verification_cases', 'kyb_decisions')
        AND column_name IN ('mode', 'provider_environment')
      ORDER BY table_name
    `.execute(db);
    expect(columns.rows).toEqual([
      { table_name: "kyb_decisions", column_name: "provider_environment" },
      { table_name: "verification_cases", column_name: "provider_environment" },
    ]);

    const cases = await db
      .selectFrom("verification_cases")
      .select(["id", "provider_environment"])
      .orderBy("sequence_number")
      .execute();
    expect(cases).toEqual([
      { id: legacy[0]?.verification_id, provider_environment: "sandbox" },
      { id: legacy[1]?.verification_id, provider_environment: "production" },
    ]);
  });

  it("preserves historical snapshots, hashes, identities and history order", async () => {
    const decisions = await db
      .selectFrom("kyb_decisions")
      .select([
        "id",
        "verification_id",
        "merchant_id",
        "provider_environment",
        "policy_snapshot",
        "policy_hash",
        "facts_snapshot",
        "created_at",
        "sequence_number",
      ])
      .where("ruleset_version", "=", "fixture-rules-v1")
      .orderBy("sequence_number")
      .execute();

    expect(decisions).toEqual(
      legacy.map(({ mode, ...previous }) => ({
        ...previous,
        provider_environment: mode === "test" ? "sandbox" : "production",
      })),
    );
  });

  it("binds new policy snapshots and deduplication to the case environment", async () => {
    await expect(insertDecision("sandbox")).resolves.toBeDefined();
    await expect(insertDecision("sandbox")).rejects.toMatchObject({ code: "23505" });
    await expect(insertDecision("sandbox", "production")).rejects.toMatchObject({ code: "23514" });
    await expect(insertDecision("production")).rejects.toMatchObject({ code: "23503" });
    await expect(insertDecision("test")).rejects.toMatchObject({ code: "23514" });
  });

  it("preserves case identity guards and database-managed versions", async () => {
    const previous = fixture();
    await expect(
      db
        .updateTable("verification_cases")
        .set({ provider_environment: "production" })
        .where("id", "=", previous.verification_id)
        .execute(),
    ).rejects.toMatchObject({ code: "23514" });

    const updated = await db
      .updateTable("verification_cases")
      .set({ last_synced_at: sql<Date>`statement_timestamp()` })
      .where("id", "=", previous.verification_id)
      .returning("version")
      .executeTakeFirst();
    expect(updated?.version).toBe(1);
  });

  it.each(["update", "delete", "truncate"] as const)(
    "keeps decision history immutable against %s",
    async (operation) => {
      const statement =
        operation === "update"
          ? sql`UPDATE public.kyb_decisions SET note = 'synthetic mutation'`
          : operation === "delete"
            ? sql`DELETE FROM public.kyb_decisions`
            : sql`TRUNCATE public.kyb_decisions`;
      await expect(statement.execute(db)).rejects.toMatchObject({
        code: "23514",
        message: "KYB decisions are append-only",
      });
    },
  );

  it("does not change payment-mode columns", async () => {
    const result = await sql<{ count: number }>`
      SELECT count(*)::integer AS count FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'mode'
        AND table_name IN ('payments', 'wallets', 'merchant_verifications')
    `.execute(db);
    expect(result.rows[0]?.count).toBe(3);
  });

  it("replays the applied migration without further changes", async () => {
    const repeated = await migrator.migrateTo(migrationName);
    expect(repeated.error).toBeUndefined();
    expect(repeated.results).toEqual([]);
  });
});
