import type { ImportSettlementPayload } from "@atlas/contract";
import type { DatabaseClient, RecordConfirmedSettlementInput } from "@atlas/db";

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
