import type { DatabaseConfig } from "@software/config";
import { Client } from "pg";

/** Authenticate and run a bounded query without starting an application pool. */
export async function checkDatabaseConnection(
  config: DatabaseConfig,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const client = new Client({
    connectionString: config.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
    query_timeout: 5_000,
    statement_timeout: 5_000,
  });

  // Connection/query failures reject their promises; also handle idle socket errors.
  client.on("error", () => {});
  const abort = () => {
    void client.end().catch(() => {});
  };
  signal.addEventListener("abort", abort, { once: true });

  try {
    await client.connect();
    signal.throwIfAborted();
    await client.query("SELECT 1");
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener("abort", abort);
    await client.end();
  }
}
