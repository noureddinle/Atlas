import type { AuditActor } from "../audit-logs/types.js";
import type { LedgerAccount } from "../ledger-accounts/types.js";

export interface PaymentProviderReceivableScope {
  payment_provider_id: number;
  mode: LedgerAccount["mode"];
  currency: string;
}

export interface ProvisionPaymentProviderReceivableInput extends PaymentProviderReceivableScope {
  actor: AuditActor;
  request_id?: string;
}

export interface PaymentProviderReceivableProvisionResult {
  account: LedgerAccount;
  created: boolean;
}

export interface PaymentProviderReceivableBalance {
  account: LedgerAccount;
  balance_minor: bigint;
}
