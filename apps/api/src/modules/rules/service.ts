import type { DatabaseClient } from "@atlas/db";
import { createMoneyRulesReadService } from "./reads.js";
import { createMoneyRulesWriteService } from "./writes.js";

export interface MoneyRulesServiceOptions {
  db: DatabaseClient;
}

export function createMoneyRulesService(options: MoneyRulesServiceOptions) {
  const reads = createMoneyRulesReadService(options);
  const writes = createMoneyRulesWriteService(options);

  return {
    list: reads.list,
    get: reads.get,
    disable: writes.disable,
  };
}

export type MoneyRulesService = ReturnType<typeof createMoneyRulesService>;
