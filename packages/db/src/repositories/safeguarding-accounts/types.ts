import type { AuditActor } from "../audit-logs/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";

export interface PartnerSafeguardScope {
  acquirer_id: number;
  mode: LedgerAccount["mode"];
  currency: string;
}

export interface ProvisionPartnerSafeguardInput extends PartnerSafeguardScope {
  actor: AuditActor;
  request_id?: string;
}

export interface PartnerSafeguardProvisionResult {
  account: LedgerAccount;
  created: boolean;
}

export interface PartnerSafeguardBalance {
  account: LedgerAccount;
  balance_minor: bigint;
}
