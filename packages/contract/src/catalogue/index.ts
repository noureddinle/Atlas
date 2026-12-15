import { accountsContract } from "../accounts/routes.js";
import { apiKeysContract } from "../api-keys/routes.js";
import { accountApplicationsContract } from "../applications/routes.js";
import { auditLogsContract } from "../audit-logs/routes.js";
import { authContract } from "../auth/routes.js";
import { paymentCallbacksContract } from "../callbacks/routes.js";
import { chatContract } from "../chat/routes.js";
import { checkoutContract } from "../checkout/routes.js";
import type { ContractGroup, HttpContract } from "../common/http.js";
import { customersContract } from "../customers/routes.js";
import { earmarksContract } from "../earmarks/routes.js";
import { echoContract } from "../echo/routes.js";
import { eventsContract } from "../events/routes.js";
import { healthContract } from "../health/routes.js";
import { invitationsContract } from "../invitations/routes.js";
import { invoicesContract } from "../invoices/index.js";
import { ledgerContract } from "../ledger/routes.js";
import { mcpContract } from "../mcp/routes.js";
import { membershipsContract } from "../memberships/routes.js";
import { merchantsContract } from "../merchants/routes.js";
import { oauthContract } from "../oauth/routes.js";
import { paymentLinksContract } from "../payment-links/routes.js";
import { paymentsContract } from "../payments/routes.js";
import { payoutsContract } from "../payouts/routes.js";
import { plansContract } from "../plans/index.js";
import { pricesContract } from "../prices/index.js";
import { productsContract } from "../products/index.js";
import { recipientsContract } from "../recipients/index.js";
import { refundsContract } from "../refunds/routes.js";
import { moneyRulesContract } from "../rules/routes.js";
import { sessionsContract } from "../sessions/routes.js";
import { settlementsContract } from "../settlements/routes.js";
import { storageContract } from "../storage/index.js";
import { subscriptionsContract } from "../subscriptions/index.js";
import { taxRatesContract } from "../tax-rates/routes.js";
import { transactionsContract } from "../transactions/routes.js";
import { transfersContract } from "../transfers/routes.js";
import { usersContract } from "../users/routes.js";
import {
  verificationCallbacksContract,
  verificationCasesContract,
} from "../verifications/cases/routes.js";
import { verificationsContract } from "../verifications/identity/routes.js";
import { recipientVerificationsContract } from "../verifications/recipients/routes.js";
import { voiceContract } from "../voice/routes.js";
import { walletsContract } from "../wallets/routes.js";
import { webhooksContract } from "../webhooks/routes.js";

export const featureContracts: Readonly<Record<string, ContractGroup>> = {
  auth: authContract,
  users: usersContract,
  sessions: sessionsContract,
  merchants: merchantsContract,
  memberships: membershipsContract,
  customers: customersContract,
  products: productsContract,
  plans: plansContract,
  prices: pricesContract,
  invoices: invoicesContract,
  subscriptions: subscriptionsContract,
  "tax-rates": taxRatesContract,
  verifications: verificationsContract,
  "verification-cases": verificationCasesContract,
  "verification-callbacks": verificationCallbacksContract,
  accounts: accountsContract,
  "recipient-verifications": recipientVerificationsContract,
  wallets: walletsContract,
  earmarks: earmarksContract,
  transfers: transfersContract,
  applications: accountApplicationsContract,
  ledger: ledgerContract,
  transactions: transactionsContract,
  payments: paymentsContract,
  refunds: refundsContract,
  payouts: payoutsContract,
  settlements: settlementsContract,
  storage: storageContract,
  "api-keys": apiKeysContract,
  "payment-links": paymentLinksContract,
  checkout: checkoutContract,
  events: eventsContract,
  webhooks: webhooksContract,
  "audit-logs": auditLogsContract,
  chat: chatContract,
  voice: voiceContract,
  invitations: invitationsContract,
  "payment-callbacks": paymentCallbacksContract,
  recipients: recipientsContract,
  rules: moneyRulesContract,
  mcp: mcpContract,
  oauth: oauthContract,
};
export const apiContracts: readonly (
  | HttpContract
  | typeof echoContract
  | (typeof healthContract)[keyof typeof healthContract]
)[] = [
  healthContract.liveness,
  healthContract.database,
  healthContract.readiness,
  echoContract,
  ...Object.values(authContract),
  ...Object.values(usersContract),
  ...Object.values(sessionsContract),
  ...Object.values(merchantsContract),
  ...Object.values(customersContract),
  ...Object.values(membershipsContract),
  ...Object.values(verificationsContract),
  ...Object.values(verificationCasesContract),
  ...Object.values(verificationCallbacksContract),
  ...Object.values(accountsContract),
  ...Object.values(recipientVerificationsContract),
  ...Object.values(walletsContract),
  ...Object.values(earmarksContract),
  ...Object.values(transfersContract),
  ...Object.values(accountApplicationsContract),
  ...Object.values(ledgerContract),
  ...Object.values(transactionsContract),
  ...Object.values(paymentsContract),
  ...Object.values(refundsContract),
  ...Object.values(payoutsContract),
  ...Object.values(settlementsContract),
  ...Object.values(storageContract),
  ...Object.values(apiKeysContract),
  ...Object.values(paymentLinksContract),
  ...Object.values(checkoutContract),
  ...Object.values(eventsContract),
  ...Object.values(webhooksContract),
  ...Object.values(auditLogsContract),
  ...Object.values(chatContract),
  ...Object.values(voiceContract),
  ...Object.values(invitationsContract),
  ...Object.values(paymentCallbacksContract),
  ...Object.values(productsContract),
  ...Object.values(plansContract),
  ...Object.values(pricesContract),
  ...Object.values(invoicesContract),
  ...Object.values(subscriptionsContract),
  ...Object.values(taxRatesContract),
  ...Object.values(recipientsContract),
  ...Object.values(moneyRulesContract),
  ...Object.values(mcpContract),
  ...Object.values(oauthContract),
];
