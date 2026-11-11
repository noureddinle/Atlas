import type { ImportSettlementPayload } from "@software/contract";
import type { DatabaseClient, RecordConfirmedSettlementInput } from "@software/db";

export type ConfirmedSettlementReport = Omit<
  RecordConfirmedSettlementInput,
  "actor" | "request_id"
>;
export interface SettlementsServiceOptions {
  db: DatabaseClient;
  /** Fetch and authenticate a complete normalized settlement for this exact scope/reference. */
  fetchSettlement(
    payload: ImportSettlementPayload,
    signal?: AbortSignal,
  ): Promise<ConfirmedSettlementReport>;
}
