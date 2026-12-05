import type { DatabaseClient } from "@atlas/db";
import { HealthRegistry, readinessCheck } from "@atlas/infra";
import { sql } from "kysely";

export interface HealthServiceOptions {
  db: DatabaseClient;
  state: { readonly acceptingWork: boolean };
}

export function createHealthService({ db, state }: HealthServiceOptions) {
  const registry = new HealthRegistry().register(readinessCheck(state)).register({
    name: "database",
    critical: true,
    check: async (signal) => {
      signal.throwIfAborted();
      await sql`select 1`.execute(db);
    },
  });

  return {
    async isReady(): Promise<boolean> {
      return (await registry.report()).status !== "down";
    },
  };
}

export type HealthService = ReturnType<typeof createHealthService>;
