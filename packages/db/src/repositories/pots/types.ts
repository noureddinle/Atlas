import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";

export type Pot = Selectable<Database["pots"]>;

export type PotBalance = Pot & {
  available_minor: bigint;

  reserved_minor: bigint;
};

export interface PotScope {
  merchant_id: string;
}

export interface PotTarget extends PotScope {
  pot_id: string;
}

export interface PotWalletTarget extends PotScope {
  wallet_id: string;
}

export interface ListPotsInput extends PotScope {
  wallet_id?: string;
  status?: Pot["status"];
  limit?: number;
  after_pot_id?: string;
}

export interface PotPage {
  items: Pot[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreatePotInput extends PotWalletTarget, Audited {
  name: string;
  target_amount_minor?: bigint | null;
}

export interface UpdatePotInput extends PotTarget, Audited {
  name?: string;
  target_amount_minor?: bigint | null;
}

export type ClosePotInput = PotTarget & Audited;