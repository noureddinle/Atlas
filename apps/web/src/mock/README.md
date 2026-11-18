# Sample data (replace me)

Everything in this folder is **placeholder data** so the UI runs before it is wired to the API.
Nothing here talks to Fastify. When a screen is connected, swap its `useQuery({ queryFn: listX })`
or `useMutation({ mutationFn: createX })` calls for the matching hook from `src/hooks/`, then
delete the mock function once nothing imports it.

```bash
# What still uses sample data
grep -rn '@/mock/' src/components | cut -d: -f1 | sort | uniq -c
```

## Where each screen's data should come from

| Sample module | Used by | Your hooks |
| --- | --- | --- |
| `api.ts` → `listPayments`, `getPayment`, `refundPayment` | Payments, Home, Customers | `usePayments` / `useInfinitePayments`, `usePayment`, `usePaymentEvents`, `useRequestRefund`, `useRefunds` |
| `api.ts` → `listLinks`, `createLink`, `setLinkActive` | Payment links, create-link dialog | `usePaymentLinks`, `useCreatePaymentLink`, `useUpdatePaymentLink` |
| `api.ts` → `listTransactions`, `getOverview` | Transactions, Home | `useLedgerTransactions`, `useWalletEntries`, `useWalletBalance` |
| `balances.ts` | Balances, Home | `useWallets`, `useWalletBalance`, `useWalletLimits`, `usePayouts`, `usePayoutQuote`, `useRequestPayout`, `useCancelPayout` |
| `customers.ts` | Customers | `useCustomers`, `useCustomer`, `useCustomerPayments`, `useUpdateCustomer`, `useAnonymizeCustomer` |
| `products.ts` | Catalog, product picker | `useProducts`, `useProduct`, `useCreateProduct`, `useUpdateProduct`, `useChangeProductStatus` + `usePrices` / `useCreatePrice` (a product's price is its own resource) |
| `invoices.ts` | Invoices, invoice editor, Home | `useInvoices`, `useInvoice`, `useInvoiceItems`, `useCreateInvoice`, `useUpdateInvoice`, `useReplaceInvoiceItems`, `useFinalizeInvoice`, `useVoidInvoice`, `useMarkInvoiceUncollectible` |
| `checkout.ts` | `/c/[token]` | `usePublicCheckout`, `usePayCheckout` |
| `settings.ts` → profile, business, taxes, team, sessions | Settings | `useCurrentUser`, `useMerchant`, `useMerchantTaxSettings`, `useTaxRates`, `useMemberships`, `useUserSessions`, `useCheckoutOrigins`, `useAccounts` |
| `developers.ts` | Settings → API keys, webhooks, logs | `useApiKeys`, `useWebhookEndpoints`, `useWebhookDeliveries`, `useAuditLogs` |
| `auth.ts` | `/login`, `/signup` | `useLogin`, `useRegister`, `useCurrentSession`, `useLogout` |
| `onboarding.ts` | Activation dialog | `useMerchant`, `useUpdateMerchantDraft`, `useAccountVerifications` |
| `cards.ts` | Cards | **No API yet.** Show "Coming soon" or hide the Cards item in `src/lib/nav.ts`. |
| `ask/answer.ts`, `ask/client.ts` | Ask Mizan | `useChat` (or `useCreateChatRun` + `useChatRun`), `useChatVoice` for the mic |
| `types.ts` | Everywhere | Replace with the inferred types from `@software/contract` as screens move over |

## Differences to fix while wiring

These come from comparing the UI with the contract, so expect them:

- **Money is a string in centimes** in the API. The `Money` component (`src/components/app/bits.tsx`) takes a number today; give it a string/`bigint` path, and show "—" when a value is missing rather than 0.
- **No disputes.** Payment statuses are `created`, `pending`, `succeeded`, `failed`, `canceled`, `partially_refunded`, `refunded`. Remove the "disputed" filter, badges and Ask Mizan's dispute answers.
- **Invoices:** the browser must not mark invoices paid. Replace "Mark as paid" with Finalize / Void / Mark uncollectible. "Overdue" is a label for an `open` invoice past its due date, not a status.
- **Checkout:** `checkout-page.tsx` still has a local card form from the prototype. The real page must show the order and hand payment to the provider (hosted page or the partner's embedded fields), and only treat the payment as done after the API says so.
- **Products:** prices are separate, immutable resources. Changing a price means archiving it and creating a new one.
- **VAT:** inclusive/exclusive is per tax rate in the API, not one global "prices include tax" switch.
- **Live activity toasts** ("New payment · MAD 640") are simulated in `api.ts` (`simulateIncomingPayment`). Remove them, or drive them from your per-resource SSE later.
- **Test/live mode:** the UI keeps it in `useMode()` (`src/components/app/providers.tsx`, saved in localStorage). Point it at your merchant/mode scope (`src/lib/scope.ts`).
