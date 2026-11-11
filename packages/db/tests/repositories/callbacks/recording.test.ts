import { createHash } from "node:crypto";
import type { PaymentCallbackVerification } from "@software/contract";
import {
  type CompiledQuery,
  type DatabaseConnection,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type QueryResult,
} from "kysely";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../../src/client/types.js";
import { recordPaymentProviderCallback } from "../../../src/repositories/callbacks/index.js";

/** Compile PostgreSQL queries and capture execution without opening a database connection. */
function createRecordingDatabase() {
  const queries: CompiledQuery[] = [];
  const connection: DatabaseConnection = {
    async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
      queries.push(query);
      return { rows: [{ id: 1n } as R] };
    },
    streamQuery() {
      throw new Error("Streaming is not used by callback recording");
    },
  };
  const driver = new DummyDriver();
  vi.spyOn(driver, "acquireConnection").mockResolvedValue(connection);

  const db = new Kysely<Database>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (client) => new PostgresIntrospector(client),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });

  return { db, queries };
}

const rejectedResults: { verification: PaymentCallbackVerification; signatureValid: boolean }[] = [
  { verification: { kind: "invalid_signature" }, signatureValid: false },
  { verification: { kind: "invalid_payload", signatureValid: false }, signatureValid: false },
  { verification: { kind: "invalid_payload", signatureValid: true }, signatureValid: true },
  { verification: { kind: "unsupported_event", signatureValid: false }, signatureValid: false },
  { verification: { kind: "unsupported_event", signatureValid: true }, signatureValid: true },
];

describe("rejected callback recording", () => {
  it.each(rejectedResults)(
    "persists $verification.kind with signature_valid=$signatureValid as a terminal rejection",
    async ({ verification, signatureValid }) => {
      const { db, queries } = createRecordingDatabase();
      const body = "untrusted=private-provider-content";

      try {
        const result = await db.transaction().execute((trx) =>
          recordPaymentProviderCallback(trx, {
            payment_provider_id: 7,
            payment_id: "00000000-0000-4000-8000-000000000001",
            raw_body: body,
            verification,
          }),
        );

        expect(result).toMatchObject({ duplicate: false, payload_matches: false });
        expect(queries).toHaveLength(1);

        const query = queries[0];
        expect(query).toBeDefined();
        if (!query) throw new Error("Callback insertion was not captured");

        expect(query.sql).toContain('insert into "payment_provider_callbacks"');
        expect(query.sql).toContain('"signature_valid"');
        expect(query.sql).toContain('"normalized_payload"');
        expect(query.sql).toContain('"processed_at"');
        expect(query.sql).toContain("statement_timestamp()");
        expect(query.sql.split(" values ")[0]).not.toContain('"payment_id"');
        expect(query.parameters.filter((value) => typeof value === "boolean")).toEqual([
          signatureValid,
        ]);
        expect(query.parameters).toContain(verification.kind);
        expect(query.parameters).toContain(null);
        expect(query.parameters).toContain(createHash("sha256").update(body, "utf8").digest("hex"));
        expect(query.parameters).toContain(Buffer.byteLength(body, "utf8"));
        expect(query.parameters).toContainEqual(expect.stringMatching(/^rejected:/));
        expect(query.parameters).not.toContain(body);
      } finally {
        await db.destroy();
      }
    },
  );
});
