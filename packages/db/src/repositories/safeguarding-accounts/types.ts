import type { AuditActor } from "../audit-logs/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";

export interface PaymentProviderSafeguardScope {
  payment_provider_id: number;
  mode: LedgerAccount["mode"];
  currency: string;
}

export interface ProvisionPaymentProviderSafeguardInput extends PaymentProviderSafeguardScope {
  actor: AuditActor;
  request_id?: string;
}

export interface PaymentProviderSafeguardProvisionResult {
  account: LedgerAccount;
  created: boolean;
}

export interface PaymentProviderSafeguardBalance {
  account: LedgerAccount;
  balance_minor: bigint;
}
