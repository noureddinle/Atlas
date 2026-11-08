import type { AuditActor } from "../audit-logs/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";

export interface PartnerReceivableScope {
  acquirer_id: number;
  mode: LedgerAccount["mode"];
  currency: string;
}

export interface ProvisionPartnerReceivableInput extends PartnerReceivableScope {
  actor: AuditActor;
  request_id?: string;
}

export interface PartnerReceivableProvisionResult {
  account: LedgerAccount;
  created: boolean;
}

export interface PartnerReceivableBalance {
  account: LedgerAccount;
  balance_minor: bigint;
}
