import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/index.js";
import type { PotTransfer } from "../pot-transfers/types.js";

export type Earmark = Selectable<Database["earmarks"]>;
export type EarmarkEvent = Selectable<Database["earmark_events"]>;

export type EarmarkEventType = "created" | "updated" | "archived";

export interface EarmarkScope {
  merchant_id: string;
}

export interface EarmarkTarget extends EarmarkScope {
  earmark_id: string;
}

export interface EarmarkWalletTarget extends EarmarkScope {
  wallet_id: string;
}

export interface ListEarmarksInput extends EarmarkScope {
  wallet_id?: string;
  archived?: boolean;
  limit?: number;
  after_earmark_id?: string;
}

export interface EarmarkPage {
  items: Earmark[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateEarmarkInput extends EarmarkWalletTarget, Audited {
  name: string;
  amount_minor: bigint;
  target_amount_minor?: bigint | null;
}

export interface UpdateEarmarkInput extends EarmarkTarget, Audited {
  name?: string;
  amount_minor?: bigint;
  target_amount_minor?: bigint | null;
}

export interface ReleaseWalletEarmarksInput extends EarmarkWalletTarget, Audited {
  amount_minor: bigint;
}

export type ArchiveEarmarkInput = EarmarkTarget & Audited;

export interface ConvertEarmarkToPotInput
  extends EarmarkTarget, Audited {
  pot_id: string;
  idempotency_key: string;
}

export interface ConvertEarmarkToPotResult {
  earmark: Earmark;
  transfer: PotTransfer;
  replayed: boolean;
}