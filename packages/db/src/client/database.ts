import { type DatabaseConfig, getDatabaseConfig } from "@software/config";
import { Kysely, PostgresDialect } from "kysely";
import { Pool, types } from "pg";
import type { Database } from "./types.js";

export function createDatabase(
  config: DatabaseConfig = getDatabaseConfig(),
): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({
      pool: new Pool({
        connectionString: config.DATABASE_URL,
        max: 10,
        connectionTimeoutMillis: 5000,
        types: {
          getTypeParser(oid, format) {
            if (oid === 20 && format !== "binary") return (value: string) => BigInt(value);
            return format === "binary"
              ? types.getTypeParser(oid, "binary")
              : types.getTypeParser(oid, "text");
          },
        },
      }),
    }),
  });
}
