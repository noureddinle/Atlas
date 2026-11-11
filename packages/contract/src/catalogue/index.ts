import { apiKeysContract } from "../api-keys/routes.js";
import { assistantContract } from "../assistant/routes.js";
import { auditLogsContract } from "../audit-logs/routes.js";
import { authContract } from "../auth/routes.js";
import { bankAccountsContract } from "../bank-accounts/routes.js";
import { checkoutContract } from "../checkout/routes.js";
import type { ContractGroup, HttpContract } from "../common/http.js";
import { echoContract } from "../echo/routes.js";
import { eventsContract } from "../events/routes.js";
import { healthContract } from "../health/routes.js";
import { invitationsContract } from "../invitations/routes.js";
import { ledgerContract } from "../ledger/routes.js";
import { membershipsContract } from "../memberships/routes.js";
import { merchantsContract } from "../merchants/routes.js";
import { paymentLinksContract } from "../payment-links/routes.js";
import { paymentsContract } from "../payments/routes.js";
import { payoutsContract } from "../payouts/routes.js";
import { refundsContract } from "../refunds/routes.js";
import { sessionsContract } from "../sessions/routes.js";
import { settlementsContract } from "../settlements/routes.js";
import { usersContract } from "../users/routes.js";
import { bankVerificationsContract } from "../verifications/bank-accounts/routes.js";
import { verificationsContract } from "../verifications/identity/routes.js";
import { voiceContract } from "../voice/routes.js";
import { walletsContract } from "../wallets/routes.js";
import { webhooksContract } from "../webhooks/routes.js";
import { paymentCallbacksContract } from "../callbacks/routes.js";
import { customersContract } from "../customers/routes.js";
import { merchantCheckoutOriginsContract } from "../merchant-checkout-origins/index.js";

/** Complete declared surface; this does not register handlers or enforce authorization. */
export const featureContracts: Readonly<Record<string, ContractGroup>> = {
  auth: authContract,
  users: usersContract,
  sessions: sessionsContract,
  merchants: merchantsContract,
  memberships: membershipsContract,
  customers: customersContract,
  verifications: verificationsContract,
  "bank-accounts": bankAccountsContract,
  "bank-verifications": bankVerificationsContract,
  wallets: walletsContract,
  ledger: ledgerContract,
  payments: paymentsContract,
  refunds: refundsContract,
  payouts: payoutsContract,
  settlements: settlementsContract,
  "api-keys": apiKeysContract,
  "payment-links": paymentLinksContract,
  checkout: checkoutContract,
  events: eventsContract,
  webhooks: webhooksContract,
  "audit-logs": auditLogsContract,
  assistant: assistantContract,
  voice: voiceContract,
  invitations: invitationsContract,
  "payment-callbacks": paymentCallbacksContract,
  "checkout-origins": merchantCheckoutOriginsContract,
};
export const apiContracts: readonly (
  | HttpContract
  | typeof echoContract
  | (typeof healthContract)[keyof typeof healthContract]
)[] = [
  healthContract.liveness,
  healthContract.database,
  echoContract,
  ...Object.values(authContract),
  ...Object.values(usersContract),
  ...Object.values(sessionsContract),
  ...Object.values(merchantsContract),
  ...Object.values(customersContract),
  ...Object.values(membershipsContract),
  ...Object.values(verificationsContract),
  ...Object.values(bankAccountsContract),
  ...Object.values(bankVerificationsContract),
  ...Object.values(walletsContract),
  ...Object.values(ledgerContract),
  ...Object.values(paymentsContract),
  ...Object.values(refundsContract),
  ...Object.values(payoutsContract),
  ...Object.values(settlementsContract),
  ...Object.values(apiKeysContract),
  ...Object.values(paymentLinksContract),
  ...Object.values(checkoutContract),
  ...Object.values(eventsContract),
  ...Object.values(webhooksContract),
  ...Object.values(auditLogsContract),
  ...Object.values(assistantContract),
  ...Object.values(voiceContract),
  ...Object.values(invitationsContract),
  ...Object.values(paymentCallbacksContract),
  ...Object.values(merchantCheckoutOriginsContract),
];
