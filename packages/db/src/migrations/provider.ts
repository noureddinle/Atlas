import type { MigrationProvider } from "kysely/migration";
import * as initial from "./0001_initial.js";

export const migrationProvider: MigrationProvider = {
  async getMigrations() {
    return { "0001_initial": initial };
  },
};
