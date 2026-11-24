import type { DatabaseClient } from "@atlas/db";
import { HealthRegistry, type JobQueue, readinessCheck } from "@atlas/infra";
import { sql } from "kysely";

export interface HealthServiceOptions {
  db: DatabaseClient;
  jobs: Pick<JobQueue, "healthCheck">;
  state: {
    readonly acceptingWork: boolean;
  };
}

export function createHealthService({ db, jobs, state }: HealthServiceOptions) {
  const registry = new HealthRegistry()
    .register(readinessCheck(state))
    .register({
      name: "database",
      critical: true,
      check: async (signal) => {
        signal.throwIfAborted();

        await sql`select 1`.execute(db);

        signal.throwIfAborted();
      },
    })
    .register(jobs.healthCheck());

  return {
    async isReady(): Promise<boolean> {
      if (!state.acceptingWork) return false;

      const report = await registry.report();

      return state.acceptingWork && report.status !== "down";
    },
  };
}

export type HealthService = ReturnType<typeof createHealthService>;
