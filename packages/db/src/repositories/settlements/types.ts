import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { settlementColumns, settlementLineColumns } from "./columns.js";
export type Settlement = Pick<
  Selectable<Database["settlements"]>,
  (typeof settlementColumns)[number]
>;
export type SettlementLine = Pick<
  Selectable<Database["settlement_lines"]>,
  (typeof settlementLineColumns)[number]
>;
export interface SettlementScope {
  merchant_id: string;
  mode: "test" | "live";
}
export interface SettlementTarget extends SettlementScope {
  settlement_id: string;
}
export interface SettlementProviderReference extends SettlementScope {
  payment_provider_id: number;
  provider_reference: string;
}
export interface ConfirmedSettlementLineInput {
  payment_id: string;
  provider_transaction_reference: string;
  amount_minor: bigint;
  fee_minor: bigint;
}
export interface RecordConfirmedSettlementInput extends SettlementProviderReference {
  period_start: string;
  period_end: string;
  settled_at: Date;
  confirmation_source: "provider_report" | "reconciliation";
  currency: "MAD";
  gross_minor: bigint;
  fees_minor: bigint;
  net_minor: bigint;
  lines: readonly ConfirmedSettlementLineInput[];
  actor: AuditActor;
  request_id?: string;
}
export interface SettlementCommandResult {
  settlement: Settlement;
  lines: SettlementLine[];
  replayed: boolean;
}
export interface ListMerchantSettlementsInput extends SettlementScope {
  limit?: number;
  after_settlement_id?: string;
}
export interface SettlementPage {
  items: Settlement[];
  next_cursor: string | null;
}
