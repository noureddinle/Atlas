import { createSettlementsProcessor } from "./processing.js";
import type { SettlementsServiceOptions } from "./types.js";

export type { ConfirmedSettlementReport, SettlementsServiceOptions } from "./types.js";
export function createSettlementsService(options: SettlementsServiceOptions) {
  return createSettlementsProcessor(options);
}
export type SettlementsService = ReturnType<typeof createSettlementsService>;
