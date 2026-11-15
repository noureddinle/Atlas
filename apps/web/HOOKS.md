# Web data layer: API client and hooks

The web app reaches the public Fastify API through one typed fetch client and
TanStack Query hooks. This document covers how the layer is organised, how to
configure it, how sessions and cache scope work, which operations are covered,
and what is still missing.

**Validation status.** Everything here is checked by typechecking and by tests
against a fake `fetch` that uses the real contract schemas. None of it has been
run against a live API, database, assistant service or browser microphone. No
screen uses these hooks yet, and the existing pages and routes are unchanged.

## Architecture and import boundaries

```text
apps/web/src/
  api/          React-free transport and typed endpoint functions
    client.ts     fetch transport: URL building, auth, idempotency, validation
    errors.ts     ApiError, NetworkError, RequestAbortedError,
                  ResponseValidationError, ScopeUnavailableError, ApiConfigurationError
    <module>.ts   one function per registered operation, e.g. listProducts()
  hooks/<module>/
    keys.ts       cache keys and invalidation prefixes
    queries.ts    queryOptions/infiniteQueryOptions factories and read hooks
    mutations.ts  write hooks and their cache updates (absent for read-only modules)
    index.ts      the module's public exports; import from here
  lib/
    environment.ts      public build configuration and same-origin browser fallback
    runtime.ts          isolated server runtimes and one browser runtime
    query-client.ts     QueryClient defaults, freshness policies, session cache clearing
    session.ts          in-memory session metadata and explicit bearer credentials
    session-provider.tsx SessionProvider, useSession, scope hooks
    scope.ts            scope types, key prefixes, placeholder rule, capabilityKey
    queries.ts          disabled-until-scoped queries and cursor pagination helpers
    submission.ts       useSubmission: scoped writes with one idempotency key each
  app/providers.tsx     client boundary for QueryClient and session providers
```

Dependencies point one way:

- `api/` imports only `@software/contract`, `zod` and other `api/` files.
- `lib/` may import from `api/`.
- `hooks/` may import from `api/`, `lib/` and another module's `keys.ts`, for
  cross-module invalidation such as refunds refreshing payments.
- Pages and components should import hooks from `hooks/<module>/index.ts`.

Request and response types are derived from the route definitions in
`@software/contract`, for example `RouteBody<typeof productsContract.create>`.
Entity types such as `Product` and `ProductResponse` come from the contract. The
web app defines no DTOs of its own, and it never imports server packages (`db`,
`crypto`, `config`, `gateways`).

Use the current feature names when consuming this layer:

- Accounts and their verification flows use `api/accounts.ts` and
  `hooks/accounts/index.ts`. Account responses contain `account`; payout inputs,
  payout responses, and assistant payout proposals identify it with `accountId`.
- Checkout sessions and approved redirect origins share `api/checkout.ts` and
  `hooks/checkout/index.ts`. Origin implementations use the `origins-*` files
  inside that hook folder. Existing checkout URLs and operation IDs are unchanged;
  session and origin cache keys remain separate and mode-scoped.
- API credentials keep `api/api-keys.ts` and `hooks/api-keys/index.ts`.

The [rename and compatibility guide](../../docs/accounts-and-checkout.md) describes
the database migration and the historical formats retained by the backend.

Every endpoint function calls `client.request(route, input)`. The input type is
derived from the route, so the compiler enforces the following:

- A session credential is required when the route's access policy is `session`
  or `merchant`.
- An `idempotencyKey` is required when the route's headers require
  `Idempotency-Key`.
- A route with a required querystring must receive its query.
- A body is required wherever the route declares one. `EmptyBodySchema` actions
  send `{}`.

Every 2xx body is validated against the route's declared success schema for that
status. Error bodies are parsed with the contract's `{ error: { code, message } }`
envelope.

## Provider and environment setup

`src/app/layout.tsx` wraps pages in the client `<AppProviders>` boundary.
`lib/runtime.ts` creates a fresh runtime during each server render; only the
browser reuses a `QueryClient`, API client and session store across navigation.
Tests can call `createAppRuntime({ baseUrl, fetch })` to get their own runtime.
The existing provider module re-exports these factories for compatibility.

| Variable                   | Meaning                                                                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_BASE_URL` | Optional public Fastify API origin, set at build time. Development defaults to `http://localhost:3000`. Production defaults to the browser origin, with `/v1` routed to Fastify by the HTTPS edge. |

Copy `apps/web/.env.example` to `apps/web/.env.local` for development. Next.js
inlines `NEXT_PUBLIC_*` variables into browser bundles, so never put secrets in
them. An explicit API URL is validated on first use and must use HTTPS in
production (loopback excepted). Credentials, query strings and fragments are
rejected. Browser hooks only call public Fastify `/v1` routes, never FastAPI or
model services. Runtime Terraform environment variables cannot rewrite a public
URL that was baked into an image.

Hook implementations and session providers declare `"use client"`; cache keys,
DTOs and transport helpers remain independent of React rendering. Server pages
render page shells and pass serializable props to client components that use
hooks. Cookie session restoration runs in an effect after hydration; server
rendering performs no private API reads and stores no shared session state.

The API's CORS configuration (`WEB_ORIGIN`) must allow the web origin, and the
assistant service's allowed voice origins must include it too.

## Authentication: storage and reload behaviour

Browser login uses `POST /v1/auth/browser/login` and a server-managed HttpOnly
session cookie. There is no JWT refresh flow. See [browser sessions](../../docs/browser-sessions.md).

- **Storage.** The session credential stays in the HttpOnly cookie. The in-memory
  store keeps only the session ID and CSRF proof; these are exposed to the client
  through credential methods. Proofs are excluded from query keys and cached
  user/session responses. Nothing is written to web storage.
- **Reload.** `SessionProvider` calls `GET /v1/auth/browser/session` to restore
  metadata and its CSRF proof. Private queries stay disabled until restoration
  succeeds. Slow/aborted bootstrap responses cannot overwrite a later login or logout.
- **Session identity.** Query keys use the server session id
  (`session.id`, a UUID that is not a credential), never the token.
- **Logout** (`useLogout`). The local session ends immediately:
  1. In-flight requests for the session are aborted.
  2. Its queries are cancelled and removed.
  3. Its mutations are removed from the mutation cache.

  The server session is then revoked using its session binding and CSRF proof,
  the cookie is cleared on success, and the result reports `serverRevoked`.
- **Logout everywhere** (`useLogoutAll`). The local session ends only after
  the server confirms, so a failure leaves the user signed in and able to retry.
- **Session replacement.** Logging in while signed in ends the previous session
  as `replaced` (the same cache cleanup as logout). The API revokes the previous
  browser session transactionally, including account switches.
- **Expiry.** A 401 ends the session only when it answers a request made with
  the _current_ credential. Each credential's 401 callback checks that it is
  still current, so a late 401 from an older session cannot sign out a newer
  one. A 403 (`forbidden`) never touches the session. Use `isForbiddenError`
  and `isUnauthorizedError` to tell them apart. `useSession()` reports
  `anonymous`, `authenticated` or `expired`.
- **Password change.** A wrong current password also answers 401. The request
  therefore opts out of expiry (`expireOnUnauthorized: false`), and a 401
  triggers a `GET /v1/auth/session` re-check that expires the session only if
  it really ended. On success the server revokes every session, so the local
  session ends as `credentials_changed`.
- **MFA and one-time secrets.** `useLogin` returns
  `{ status: "mfa_required", expiresAt }` when MFA applies. The challenge token
  is discarded because the verify route is not mounted (see gaps below). The
  following writes set `sensitive: true`, which gives the mutation `gcTime: 0`
  so its result or input leaves the mutation cache as soon as nothing observes
  it:
  - writes whose input holds a password, token or RIB;
  - API key create and rotate, and webhook create and rotate-secret;
  - checkout session create, payment-link open-checkout and checkout pay.

  Their secrets are returned to the caller once for display or navigation, and
  only sanitised projections, such as `{ apiKey }` without `secret`, are
  written to the query cache.

## Scope, keys and placeholders

Merchant hooks take an explicit target `{ merchantId, mode }` (or `merchantId`
for merchant-level resources) and add the current session id themselves. Keys
contain every input that affects the response:

```text
["session", sessionId, "merchant", merchantId, mode, "products", "list", query]
["session", sessionId, "merchant", merchantId, mode, "products", "infinite", filters]
["session", sessionId, "merchant", merchantId, mode, "products", "detail", productId]
["session", sessionId, "merchant", merchantId, "members", "list", query]   (no mode)
["session", sessionId, "merchants", "list", query]                          (session-level)
["public", "checkout", capabilityKey(token)]                                (no session)
```

- **Disabled queries.** A hook stays disabled when there is no session, no
  target, or a required id is missing. `fetchStatus` is then `idle` and there
  is no data, so check `isLoading` rather than `isPending`.
- **Placeholders.** List queries reuse the previous page only for filter or
  page changes within the same session, merchant, mode and resource
  (`keepPreviousWithin`). After a scope switch nothing is shown until the new
  scope loads.
- **Capability tokens.** Public checkout tokens are replaced in keys by an
  opaque per-page-load handle (`capabilityKey`). Payment-link slugs are public
  identifiers and appear as-is.

## Queries

| Policy (`lib/query-client.ts`)   | `staleTime`                              | Used by                                                                                                                                                |
| -------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `session`                        | 60 s                                     | current session, current user, user sessions                                                                                                           |
| `configuration`                  | 5 min                                    | products, plans, prices, API keys, webhook endpoints, checkout origins, bank accounts and bank verifications                                           |
| `records`                        | 30 s                                     | merchants, members, customers, invoices, subscriptions, payment links, checkout sessions, audit logs, webhook deliveries, wallet limits                |
| `financial`                      | 0                                        | payments and events, refunds, payouts and quotes, settlements and lines, wallets and balances, ledger, invoice balance and payments, customer payments |
| assistant jobs                   | 0 while active, `Infinity` once terminal | `useAssistantJob`                                                                                                                                      |
| public checkout and payment link | 0                                        | `usePublicCheckout`, `usePublicPaymentLink`                                                                                                            |

- **Retries.** Reads retry at most twice, and only for transient failures:
  - network errors;
  - API 429, 500, 502, 503 and 504;
  - non-API proxy pages with a 502, 503 or 504 status.

  The backoff is exponential, or follows a readable `Retry-After`. Cancellation,
  401, 403, 404, 409, validation errors, contract mismatches and missing scope
  are never retried. Mutations never retry implicitly.
- **Cancellation.** Query functions pass TanStack's `AbortSignal` to `fetch`,
  combined with the session's signal. A response that arrives after its
  session ended is rejected as `RequestAbortedError("session_ended")` and never
  reaches the cache.
- **Pagination.** The API uses opaque cursors, and `limit` and `cursor` stay
  strings. `useXxx(target, { limit, cursor, ... })` returns one page.
  `useInfiniteXxx(target, filters)` follows `nextCursor` and stops when it is
  `null`. The two use separate keys.
- **Factories for prefetching.** Every read exports its options factory, e.g.
  `productListOptions(context, scope, query)`, `productInfiniteOptions` and
  `productOptions`.

## Mutations

Write hooks are built on `useSubmission` (`lib/submission.ts`):

- `mutate(input)` captures the scope selected at that moment together with the
  input, and generates one idempotency key for that logical submission. If the
  selected merchant or mode changes while a request is pending, cache updates
  still target the original scope. This matters because TanStack replaces a
  pending mutation's callbacks on every render, so the scope travels in the
  mutation variables.
- `resubmit()` resends the last submission unchanged: same scope, input and
  idempotency key. Use it when the outcome is unknown, for example after a
  `NetworkError`. A new `mutate()` always gets a fresh key.
- When the submitting session has ended by the time a response arrives, the
  cache is not written, and the hook resets once the session changes.
- After success, the server's validated response is written into the detail
  key only when the write returns the same schema as the detail read. Customers
  and invoices do not: their writes omit details the authorized `get` returns,
  so those details are invalidated instead. Related lists and resources are
  then invalidated, e.g. a refund refreshes the payment, payment lists and
  wallets.
- Money outcomes stay server-authoritative. Nothing is optimistic for payments,
  refunds, payouts, invoices, subscriptions or checkout. A hosted-page
  redirect is not treated as a payment result.
- Hooks return typed data and errors only. Navigation, toasts, dialogs and
  forms belong to consumers, through per-call `onSuccess` and `onError` or the
  returned state.

## Usage

```tsx
import { NetworkError } from "../api/errors.js";
import { useCreateProduct, useInfiniteProducts, useProducts } from "../hooks/products/index.js";

function Products({ merchantId }: { merchantId: string }) {
  const target = { merchantId, mode: "test" } as const;
  const products = useProducts(target, { active: "true", limit: "25" });
  const feed = useInfiniteProducts(target, { active: "true" });
  const createProduct = useCreateProduct(target);

  const submit = () => createProduct.mutate({ name: "Mint tea" });
  // Unknown outcome after a network failure: resend the same submission and key.
  const retry = () => {
    if (createProduct.error instanceof NetworkError) createProduct.resubmit();
  };
  const more = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  };
  // ...render products.data?.items, feed.data?.pages, createProduct.error
}
```

```tsx
import { useLogin, useLogout } from "../hooks/auth/index.js";
import { useSession } from "../lib/session-provider.js";

const session = useSession(); // { status: "anonymous" | "authenticated" | "expired", ... }
const login = useLogin();
const logout = useLogout();

login.mutate(
  { email, password },
  { onSuccess: (result) => (result.status === "mfa_required" ? showMfaUnavailable() : goHome()) },
);
logout.mutate(); // resolves { serverRevoked: true } or { serverRevoked: false, reason }
```

```ts
// Route-level prefetch outside React, sharing the hooks' definitions.
const { queryClient, client, sessions } = getAppRuntime();
await queryClient.prefetchQuery(
  productListOptions({ client, sessions }, { sessionId, merchantId, mode: "test" }),
);
```

## Assistant

All assistant HTTP calls live in `api/assistant.ts` and `hooks/assistant/`.
There is no generic jobs framework.

- **Chat.** `useAssistantChat(target)` is a mutation for `POST .../assistant/chat`.
- **Background jobs.**
  1. `useCreateAssistantJob(target)` queues a request with an idempotency key
     and seeds the job cache with the 202 response.
  2. `useAssistantJob(target, jobId)` polls the job while it is queued or
     running: every 2 s (the API's documented `Retry-After: 2`), then 5 s,
     then 10 s, stopping after 138 polls (about 15 minutes).
  3. Polling stops on `succeeded` or `failed`, on any non-transient error
     (expired session, lost membership, a job owned by someone else) and while
     the scope or job id is unavailable. A readable `Retry-After` on an error
     slows polling down. `refetch()` still works after the cap.
- **Action cards are proposals.** `refund_proposal` and `payout_proposal` cards
  have no execution authority. Show them, ask the user to confirm, and only
  then call the ordinary hook:

  ```tsx
  const refund = useRequestRefund(target);
  const confirm = (card: AssistantActionCard) => {
    if (card.type !== "refund_proposal") return;
    refund.mutate({ paymentId: card.paymentId, amountMinor: card.amountMinor, currency: "MAD", reason: card.reason });
  };
  ```

  Nothing in this layer executes a card automatically.
- **Voice.** `useAssistantVoice(target)` follows the existing protocol:
  1. `connect()` requests a 60-second token from the public voice-token
     endpoint.
  2. It opens the `websocketUrl` the server returns and sends
     `{ type: "authenticate", token }` as the first frame. The token is never
     put in the URL and never stored in state or cache.
  3. `startTurn`, `sendAudio` (mono 16 kHz s16le PCM, split into frames of at
     most 32,000 bytes, capped at 30 s per utterance), `commitTurn` and
     `cancelTurn` map to the protocol's control events. `startMicrophone()`
     captures through an AudioWorklet (`pcm-capture.worklet.js`, emitted as a
     same-origin asset), downsamples to 16 kHz and commits automatically at
     the utterance limit.
  4. Events from a cancelled or superseded turn are ignored.
  5. `disconnect()`, a session, merchant or mode change, and unmount all
     abort a pending token request, close the socket, detach its listeners and
     release the microphone and AudioContext.

## Operation coverage

All 130 browser-facing operations mounted in `apps/api/src/app/routes.ts` are
covered. `{m}` = `/v1/merchants/:merchantId`, `{mm}` = `/v1/merchants/:merchantId/:mode`.
All 29 cursor-paginated lists have both a single-page hook and a `useInfinite…`
hook, and every read also exports its `…Options` factory.

| Operation                      | Route                                                                  | Client function                                      | Hooks                                                                     |
| ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| `authRegister`                 | `POST /v1/auth/register`                                               | `api/auth.ts` `register`                             | `useRegister`                                                             |
| `authBrowserLogin`             | `POST /v1/auth/browser/login`                                          | `api/auth.ts` `login`                                | `useLogin`                                                                |
| `authBrowserSession`           | `GET /v1/auth/browser/session`                                         | `api/auth.ts` `getBrowserSession`                    | Automatic `SessionProvider` restoration                                   |
| `authCurrent`                  | `GET /v1/auth/session`                                                 | `api/auth.ts` `getCurrentSession`                    | `useCurrentSession` (also the 401 re-check inside `useChangePassword`)    |
| `authLogout`                   | `POST /v1/auth/logout`                                                 | `api/auth.ts` `logout`                               | `useLogout` (also best-effort revoke of a replaced session in `useLogin`) |
| `authLogoutAll`                | `POST /v1/auth/logout-all`                                             | `api/auth.ts` `logoutAll`                            | `useLogoutAll`                                                            |
| `authRequestPasswordReset`     | `POST /v1/auth/password/reset-request`                                 | `api/auth.ts` `requestPasswordReset`                 | `useRequestPasswordReset`                                                 |
| `authResetPassword`            | `POST /v1/auth/password/reset`                                         | `api/auth.ts` `resetPassword`                        | `useResetPassword`                                                        |
| `authChangePassword`           | `POST /v1/auth/password/change`                                        | `api/auth.ts` `changePassword`                       | `useChangePassword`                                                       |
| `authRequestEmailVerification` | `POST /v1/auth/email/verification-request`                             | `api/auth.ts` `requestEmailVerification`             | `useRequestEmailVerification`                                             |
| `authVerifyEmail`              | `POST /v1/auth/email/verify`                                           | `api/auth.ts` `verifyEmail`                          | `useVerifyEmail`                                                          |
| `usersCurrent`                 | `GET /v1/users/me`                                                     | `api/users.ts` `getCurrentUser`                      | `useCurrentUser`                                                          |
| `usersUpdateProfile`           | `PATCH /v1/users/me`                                                   | `api/users.ts` `updateCurrentUser`                   | `useUpdateCurrentUser`                                                    |
| `sessionsList`                 | `GET /v1/sessions`                                                     | `api/sessions.ts` `listUserSessions`                 | `useUserSessions`, `useInfiniteUserSessions`                              |
| `sessionsRevoke`               | `DELETE /v1/sessions/:sessionId`                                       | `api/sessions.ts` `revokeUserSession`                | `useRevokeUserSession`                                                    |
| `merchantsCreate`              | `POST /v1/merchants`                                                   | `api/merchants.ts` `createMerchant`                  | `useCreateMerchant`                                                       |
| `merchantsList`                | `GET /v1/merchants`                                                    | `api/merchants.ts` `listMerchants`                   | `useInfiniteMerchants`, `useMerchants`                                    |
| `merchantsGet`                 | `GET {m}`                                                              | `api/merchants.ts` `getMerchant`                     | `useMerchant`                                                             |
| `merchantsUpdateProfile`       | `PATCH {m}`                                                            | `api/merchants.ts` `updateMerchantProfile`           | `useUpdateMerchantProfile`                                                |
| `merchantsUpdateDraft`         | `PATCH {m}/draft`                                                      | `api/merchants.ts` `updateMerchantDraft`             | `useUpdateMerchantDraft`                                                  |
| `membershipsList`              | `GET {m}/members`                                                      | `api/memberships.ts` `listMemberships`               | `useInfiniteMemberships`, `useMemberships`                                |
| `membershipsAdd`               | `POST {m}/members`                                                     | `api/memberships.ts` `addMember`                     | `useAddMember`                                                            |
| `membershipsGet`               | `GET {m}/members/:userId`                                              | `api/memberships.ts` `getMembership`                 | `useMembership`                                                           |
| `membershipsChangeRole`        | `PATCH {m}/members/:userId`                                            | `api/memberships.ts` `changeMemberRole`              | `useChangeMemberRole`                                                     |
| `membershipsRemove`            | `DELETE {m}/members/:userId`                                           | `api/memberships.ts` `removeMember`                  | `useRemoveMember`                                                         |
| `customersCreate`              | `POST {mm}/customers`                                                  | `api/customers.ts` `createCustomer`                  | `useCreateCustomer`                                                       |
| `customersList`                | `GET {mm}/customers`                                                   | `api/customers.ts` `listCustomers`                   | `useCustomers`, `useInfiniteCustomers`                                    |
| `customersGet`                 | `GET {mm}/customers/:customerId`                                       | `api/customers.ts` `getCustomer`                     | `useCustomer`                                                             |
| `customersUpdate`              | `PATCH {mm}/customers/:customerId`                                     | `api/customers.ts` `updateCustomer`                  | `useUpdateCustomer`                                                       |
| `customersAnonymize`           | `POST {mm}/customers/:customerId/anonymize`                            | `api/customers.ts` `anonymizeCustomer`               | `useAnonymizeCustomer`                                                    |
| `customersPayments`            | `GET {mm}/customers/:customerId/payments`                              | `api/customers.ts` `listCustomerPayments`            | `useCustomerPayments`, `useInfiniteCustomerPayments`                      |
| `productsCreate`               | `POST {mm}/products`                                                   | `api/products.ts` `createProduct`                    | `useCreateProduct`                                                        |
| `productsList`                 | `GET {mm}/products`                                                    | `api/products.ts` `listProducts`                     | `useInfiniteProducts`, `useProducts`                                      |
| `productsGet`                  | `GET {mm}/products/:productId`                                         | `api/products.ts` `getProduct`                       | `useProduct`                                                              |
| `productsUpdate`               | `PATCH {mm}/products/:productId`                                       | `api/products.ts` `updateProduct`                    | `useUpdateProduct`                                                        |
| `productsChangeStatus`         | `PATCH {mm}/products/:productId/status`                                | `api/products.ts` `changeProductStatus`              | `useChangeProductStatus`                                                  |
| `plansCreate`                  | `POST {mm}/products/:productId/plans`                                  | `api/plans.ts` `createPlan`                          | `useCreatePlan`                                                           |
| `plansList`                    | `GET {mm}/products/:productId/plans`                                   | `api/plans.ts` `listPlans`                           | `useInfinitePlans`, `usePlans`                                            |
| `plansGet`                     | `GET {mm}/products/:productId/plans/:planId`                           | `api/plans.ts` `getPlan`                             | `usePlan`                                                                 |
| `plansUpdate`                  | `PATCH {mm}/products/:productId/plans/:planId`                         | `api/plans.ts` `updatePlan`                          | `useUpdatePlan`                                                           |
| `plansChangeStatus`            | `PATCH {mm}/products/:productId/plans/:planId/status`                  | `api/plans.ts` `changePlanStatus`                    | `useChangePlanStatus`                                                     |
| `pricesCreate`                 | `POST {mm}/products/:productId/prices`                                 | `api/prices.ts` `createPrice`                        | `useCreatePrice`                                                          |
| `pricesList`                   | `GET {mm}/products/:productId/prices`                                  | `api/prices.ts` `listPrices`                         | `useInfinitePrices`, `usePrices`                                          |
| `pricesGet`                    | `GET {mm}/products/:productId/prices/:priceId`                         | `api/prices.ts` `getPrice`                           | `usePrice`                                                                |
| `pricesUpdate`                 | `PATCH {mm}/products/:productId/prices/:priceId`                       | `api/prices.ts` `updatePrice`                        | `useUpdatePrice`                                                          |
| `pricesChangeStatus`           | `PATCH {mm}/products/:productId/prices/:priceId/status`                | `api/prices.ts` `changePriceStatus`                  | `useChangePriceStatus`                                                    |
| `invoicesCreate`               | `POST {mm}/invoices`                                                   | `api/invoices.ts` `createInvoice`                    | `useCreateInvoice`                                                        |
| `invoicesList`                 | `GET {mm}/invoices`                                                    | `api/invoices.ts` `listInvoices`                     | `useInfiniteInvoices`, `useInvoices`                                      |
| `invoicesGet`                  | `GET {mm}/invoices/:invoiceId`                                         | `api/invoices.ts` `getInvoice`                       | `useInvoice`                                                              |
| `invoicesUpdate`               | `PATCH {mm}/invoices/:invoiceId`                                       | `api/invoices.ts` `updateInvoice`                    | `useUpdateInvoice`                                                        |
| `invoicesUpdateMetadata`       | `PATCH {mm}/invoices/:invoiceId/metadata`                              | `api/invoices.ts` `updateInvoiceMetadata`            | `useUpdateInvoiceMetadata`                                                |
| `invoicesItems`                | `GET {mm}/invoices/:invoiceId/items`                                   | `api/invoices.ts` `listInvoiceItems`                 | `useInvoiceItems`                                                         |
| `invoicesReplaceItems`         | `PATCH {mm}/invoices/:invoiceId/items`                                 | `api/invoices.ts` `replaceInvoiceItems`              | `useReplaceInvoiceItems`                                                  |
| `invoicesFinalize`             | `POST {mm}/invoices/:invoiceId/finalize`                               | `api/invoices.ts` `finalizeInvoice`                  | `useFinalizeInvoice`                                                      |
| `invoicesVoid`                 | `POST {mm}/invoices/:invoiceId/void`                                   | `api/invoices.ts` `voidInvoice`                      | `useVoidInvoice`                                                          |
| `invoicesMarkUncollectible`    | `POST {mm}/invoices/:invoiceId/uncollectible`                          | `api/invoices.ts` `markInvoiceUncollectible`         | `useMarkInvoiceUncollectible`                                             |
| `invoicesBalance`              | `GET {mm}/invoices/:invoiceId/balance`                                 | `api/invoices.ts` `getInvoiceBalance`                | `useInvoiceBalance`                                                       |
| `invoicesPayments`             | `GET {mm}/invoices/:invoiceId/payments`                                | `api/invoices.ts` `listInvoicePayments`              | `useInfiniteInvoicePayments`, `useInvoicePayments`                        |
| `subscriptionsCreate`          | `POST {mm}/subscriptions`                                              | `api/subscriptions.ts` `createSubscription`          | `useCreateSubscription`                                                   |
| `subscriptionsList`            | `GET {mm}/subscriptions`                                               | `api/subscriptions.ts` `listSubscriptions`           | `useInfiniteSubscriptions`, `useSubscriptions`                            |
| `subscriptionsGet`             | `GET {mm}/subscriptions/:subscriptionId`                               | `api/subscriptions.ts` `getSubscription`             | `useSubscription`                                                         |
| `subscriptionsUpdate`          | `PATCH {mm}/subscriptions/:subscriptionId`                             | `api/subscriptions.ts` `updateSubscription`          | `useUpdateSubscription`                                                   |
| `subscriptionsCancel`          | `POST {mm}/subscriptions/:subscriptionId/cancel`                       | `api/subscriptions.ts` `cancelSubscription`          | `useCancelSubscription`                                                   |
| `subscriptionsSetCancellation` | `PATCH {mm}/subscriptions/:subscriptionId/cancellation`                | `api/subscriptions.ts` `setSubscriptionCancellation` | `useSetSubscriptionCancellation`                                          |
| `accountsCreate`               | `POST {m}/accounts`                                                    | `api/accounts.ts` `createAccount`                    | `useCreateAccount`                                                        |
| `accountsList`                 | `GET {m}/accounts`                                                     | `api/accounts.ts` `listAccounts`                     | `useAccounts`, `useInfiniteAccounts`                                      |
| `accountsGet`                  | `GET {m}/accounts/:accountId`                                          | `api/accounts.ts` `getAccount`                       | `useAccount`                                                              |
| `accountsSetDefault`           | `POST {m}/accounts/:accountId/default`                                 | `api/accounts.ts` `setDefaultAccount`                | `useSetDefaultAccount`                                                    |
| `accountsDisable`              | `POST {m}/accounts/:accountId/disable`                                 | `api/accounts.ts` `disableAccount`                   | `useDisableAccount`                                                       |
| `accountVerificationsStart`    | `POST {mm}/accounts/:accountId/verifications`                          | `api/accounts.ts` `startAccountVerification`         | `useStartAccountVerification`                                             |
| `accountVerificationsList`     | `GET {mm}/accounts/:accountId/verifications`                           | `api/accounts.ts` `listAccountVerifications`         | `useAccountVerifications`, `useInfiniteAccountVerifications`              |
| `accountVerificationsGet`      | `GET {mm}/accounts/:accountId/verifications/:verificationId`           | `api/accounts.ts` `getAccountVerification`           | `useAccountVerification`                                                  |
| `walletsList`                  | `GET {mm}/wallets`                                                     | `api/wallets.ts` `listWallets`                       | `useInfiniteWallets`, `useWallets`                                        |
| `walletsGet`                   | `GET {mm}/wallets/:walletId`                                           | `api/wallets.ts` `getWallet`                         | `useWallet`                                                               |
| `walletsBalance`               | `GET {mm}/wallets/:walletId/balance`                                   | `api/wallets.ts` `getWalletBalance`                  | `useWalletBalance`                                                        |
| `walletsLimits`                | `GET {mm}/wallets/:walletId/limits`                                    | `api/wallets.ts` `getWalletLimits`                   | `useWalletLimits`                                                         |
| `ledgerList`                   | `GET {mm}/ledger/transactions`                                         | `api/ledger.ts` `listLedgerTransactions`             | `useInfiniteLedgerTransactions`, `useLedgerTransactions`                  |
| `ledgerGet`                    | `GET {mm}/ledger/transactions/:transactionId`                          | `api/ledger.ts` `getLedgerTransaction`               | `useLedgerTransaction`                                                    |
| `ledgerWalletEntries`          | `GET {mm}/wallets/:walletId/entries`                                   | `api/ledger.ts` `listWalletEntries`                  | `useInfiniteWalletEntries`, `useWalletEntries`                            |
| `paymentsCreate`               | `POST {mm}/payments`                                                   | `api/payments.ts` `createPayment`                    | `useCreatePayment`                                                        |
| `paymentsList`                 | `GET {mm}/payments`                                                    | `api/payments.ts` `listPayments`                     | `useInfinitePayments`, `usePayments`                                      |
| `paymentsGet`                  | `GET {mm}/payments/:paymentId`                                         | `api/payments.ts` `getPayment`                       | `usePayment`                                                              |
| `paymentsEvents`               | `GET {mm}/payments/:paymentId/events`                                  | `api/payments.ts` `listPaymentEvents`                | `useInfinitePaymentEvents`, `usePaymentEvents`                            |
| `refundsRequest`               | `POST {mm}/refunds`                                                    | `api/refunds.ts` `requestRefund`                     | `useRequestRefund`                                                        |
| `refundsList`                  | `GET {mm}/refunds`                                                     | `api/refunds.ts` `listRefunds`                       | `useInfiniteRefunds`, `useRefunds`                                        |
| `refundsGet`                   | `GET {mm}/refunds/:refundId`                                           | `api/refunds.ts` `getRefund`                         | `useRefund`                                                               |
| `refundsCancel`                | `POST {mm}/refunds/:refundId/cancel`                                   | `api/refunds.ts` `cancelRefund`                      | `useCancelRefund`                                                         |
| `payoutsQuote`                 | `GET {mm}/payouts/quote`                                               | `api/payouts.ts` `getPayoutQuote`                    | `usePayoutQuote`                                                          |
| `payoutsRequest`               | `POST {mm}/payouts`                                                    | `api/payouts.ts` `requestPayout`                     | `useRequestPayout`                                                        |
| `payoutsList`                  | `GET {mm}/payouts`                                                     | `api/payouts.ts` `listPayouts`                       | `useInfinitePayouts`, `usePayouts`                                        |
| `payoutsGet`                   | `GET {mm}/payouts/:payoutId`                                           | `api/payouts.ts` `getPayout`                         | `usePayout`                                                               |
| `payoutsCancel`                | `POST {mm}/payouts/:payoutId/cancel`                                   | `api/payouts.ts` `cancelPayout`                      | `useCancelPayout`                                                         |
| `settlementsList`              | `GET {mm}/settlements`                                                 | `api/settlements.ts` `listSettlements`               | `useInfiniteSettlements`, `useSettlements`                                |
| `settlementsGet`               | `GET {mm}/settlements/:settlementId`                                   | `api/settlements.ts` `getSettlement`                 | `useSettlement`                                                           |
| `settlementsLines`             | `GET {mm}/settlements/:settlementId/lines`                             | `api/settlements.ts` `listSettlementLines`           | `useInfiniteSettlementLines`, `useSettlementLines`                        |
| `apiKeysCreate`                | `POST {mm}/api-keys`                                                   | `api/api-keys.ts` `createApiKey`                     | `useCreateApiKey`                                                         |
| `apiKeysList`                  | `GET {mm}/api-keys`                                                    | `api/api-keys.ts` `listApiKeys`                      | `useApiKeys`, `useInfiniteApiKeys`                                        |
| `apiKeysGet`                   | `GET {mm}/api-keys/:apiKeyId`                                          | `api/api-keys.ts` `getApiKey`                        | `useApiKey`                                                               |
| `apiKeysRename`                | `PATCH {mm}/api-keys/:apiKeyId`                                        | `api/api-keys.ts` `renameApiKey`                     | `useRenameApiKey`                                                         |
| `apiKeysRevoke`                | `POST {mm}/api-keys/:apiKeyId/revoke`                                  | `api/api-keys.ts` `revokeApiKey`                     | `useRevokeApiKey`                                                         |
| `apiKeysRotate`                | `POST {mm}/api-keys/:apiKeyId/rotate`                                  | `api/api-keys.ts` `rotateApiKey`                     | `useRotateApiKey`                                                         |
| `paymentLinksCreate`           | `POST {mm}/payment-links`                                              | `api/payment-links.ts` `createPaymentLink`           | `useCreatePaymentLink`                                                    |
| `paymentLinksList`             | `GET {mm}/payment-links`                                               | `api/payment-links.ts` `listPaymentLinks`            | `useInfinitePaymentLinks`, `usePaymentLinks`                              |
| `paymentLinksGet`              | `GET {mm}/payment-links/:paymentLinkId`                                | `api/payment-links.ts` `getPaymentLink`              | `usePaymentLink`                                                          |
| `paymentLinksUpdate`           | `PATCH {mm}/payment-links/:paymentLinkId`                              | `api/payment-links.ts` `updatePaymentLink`           | `useUpdatePaymentLink`                                                    |
| `paymentLinksPublicGet`        | `GET /v1/public/payment-links/:slug`                                   | `api/payment-links.ts` `getPublicPaymentLink`        | `usePublicPaymentLink`                                                    |
| `paymentLinksOpenCheckout`     | `POST /v1/public/payment-links/:slug/checkout`                         | `api/payment-links.ts` `openPaymentLinkCheckout`     | `useOpenPaymentLinkCheckout`                                              |
| `checkoutCreate`               | `POST {mm}/checkout-sessions`                                          | `api/checkout.ts` `createCheckoutSession`            | `useCreateCheckoutSession`                                                |
| `checkoutList`                 | `GET {mm}/checkout-sessions`                                           | `api/checkout.ts` `listCheckoutSessions`             | `useCheckoutSessions`, `useInfiniteCheckoutSessions`                      |
| `checkoutGet`                  | `GET {mm}/checkout-sessions/:checkoutSessionId`                        | `api/checkout.ts` `getCheckoutSession`               | `useCheckoutSession`                                                      |
| `checkoutExpire`               | `POST {mm}/checkout-sessions/:checkoutSessionId/expire`                | `api/checkout.ts` `expireCheckoutSession`            | `useExpireCheckoutSession`                                                |
| `checkoutPublicGet`            | `GET /v1/public/checkout/:checkoutToken`                               | `api/checkout.ts` `getPublicCheckout`                | `usePublicCheckout`                                                       |
| `checkoutPay`                  | `POST /v1/public/checkout/:checkoutToken/pay`                          | `api/checkout.ts` `payCheckout`                      | `usePayCheckout`                                                          |
| `webhooksCreate`               | `POST {mm}/webhook-endpoints`                                          | `api/webhooks.ts` `createWebhookEndpoint`            | `useCreateWebhookEndpoint`                                                |
| `webhooksList`                 | `GET {mm}/webhook-endpoints`                                           | `api/webhooks.ts` `listWebhookEndpoints`             | `useInfiniteWebhookEndpoints`, `useWebhookEndpoints`                      |
| `webhooksGet`                  | `GET {mm}/webhook-endpoints/:endpointId`                               | `api/webhooks.ts` `getWebhookEndpoint`               | `useWebhookEndpoint`                                                      |
| `webhooksUpdate`               | `PATCH {mm}/webhook-endpoints/:endpointId`                             | `api/webhooks.ts` `updateWebhookEndpoint`            | `useUpdateWebhookEndpoint`                                                |
| `webhooksRemove`               | `DELETE {mm}/webhook-endpoints/:endpointId`                            | `api/webhooks.ts` `removeWebhookEndpoint`            | `useRemoveWebhookEndpoint`                                                |
| `webhooksRotateSecret`         | `POST {mm}/webhook-endpoints/:endpointId/rotate-secret`                | `api/webhooks.ts` `rotateWebhookSecret`              | `useRotateWebhookSecret`                                                  |
| `webhooksDeliveries`           | `GET {mm}/webhook-endpoints/:endpointId/deliveries`                    | `api/webhooks.ts` `listWebhookDeliveries`            | `useInfiniteWebhookDeliveries`, `useWebhookDeliveries`                    |
| `webhooksDelivery`             | `GET {mm}/webhook-endpoints/:endpointId/deliveries/:deliveryId`        | `api/webhooks.ts` `getWebhookDelivery`               | `useWebhookDelivery`                                                      |
| `webhooksRetry`                | `POST {mm}/webhook-endpoints/:endpointId/deliveries/:deliveryId/retry` | `api/webhooks.ts` `retryWebhookDelivery`             | `useRetryWebhookDelivery`                                                 |
| `auditLogsList`                | `GET {m}/audit-logs`                                                   | `api/audit-logs.ts` `listAuditLogs`                  | `useAuditLogs`, `useInfiniteAuditLogs`                                    |
| `assistantJobsCreate`          | `POST {mm}/assistant/jobs`                                             | `api/assistant.ts` `createAssistantJob`              | `useCreateAssistantJob`                                                   |
| `assistantJobsGet`             | `GET {mm}/assistant/jobs/:assistantJobId`                              | `api/assistant.ts` `getAssistantJob`                 | `useAssistantJob`                                                         |
| `assistantChat`                | `POST {mm}/assistant/chat`                                             | `api/assistant.ts` `chatWithAssistant`               | `useAssistantChat`                                                        |
| `voiceCreateToken`             | `POST {mm}/assistant/voice-token`                                      | `api/assistant.ts` `createVoiceToken`                | `useAssistantVoice`                                                       |
| `checkoutOriginsCreate`        | `POST {mm}/checkout-origins`                                           | `api/checkout.ts` `createCheckoutOrigin`             | `useCreateCheckoutOrigin`                                                 |
| `checkoutOriginsList`          | `GET {mm}/checkout-origins`                                            | `api/checkout.ts` `listCheckoutOrigins`              | `useCheckoutOrigins`, `useInfiniteCheckoutOrigins`                        |
| `checkoutOriginsGet`           | `GET {mm}/checkout-origins/:checkoutOriginId`                          | `api/checkout.ts` `getCheckoutOrigin`                | `useCheckoutOrigin`                                                       |
| `checkoutOriginsUpdate`        | `PATCH {mm}/checkout-origins/:checkoutOriginId`                        | `api/checkout.ts` `updateCheckoutOrigin`             | `useUpdateCheckoutOrigin`                                                 |

## Unsupported endpoints and integration gaps

**Declared in `@software/contract` but not mounted by the API.** These were not
implemented, so no client function exists to call a route that would 404:

| Feature                   | Operations                                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth MFA and email change | `authVerifyLoginMfa`, `authMfaStatus`, `authStartMfaEnrollment`, `authConfirmMfaEnrollment`, `authDisableMfa`, `authRegenerateRecoveryCodes`, `authRequestEmailChange`, `authConfirmEmailChange` |
| Subscriptions             | `subscriptionsInvoices` (`GET {mm}/subscriptions/:subscriptionId/invoices`)                                                                                                                      |
| Merchant tax defaults     | `merchantsGetTaxSettings`, `merchantsUpdateTaxSettings`                                                                                                                                          |
| Tax rates                 | `taxRatesCreate`, `taxRatesList`, `taxRatesGet`, `taxRatesUpdate`                                                                                                                                |
| Identity verification     | `verificationsStart`, `verificationsList`, `verificationsGet` (bank-account verifications are mounted and covered)                                                                               |
| Merchant events           | `eventsList`, `eventsGet`                                                                                                                                                                        |
| Invitations               | `invitationsCreate`, `invitationsList`, `invitationsGet`, `invitationsRevoke`, `invitationsResend`, `invitationsAccept`                                                                          |

**Deliberately excluded** because they are not browser operations:

- `POST /v1/callbacks/payments/:paymentId` (payment provider callbacks);
- `/health`, `/health/db` and `/v1/_echo`;
- `POST /internal/assistant/tools`;
- FastAPI and model routes;
- queue and job payload schemas;
- worker administration.

**Integration gaps:**

- **MFA login cannot complete.** If an account requires MFA, `useLogin`
  returns `mfa_required` and the user cannot finish signing in until
  `POST /v1/auth/mfa/verify` is mounted.
- **Gateway acceptance remains.** The API exposes `Retry-After` and permits
  credentialed CORS for `WEB_ORIGIN`. Verify deployed HTTPS cookie policy and
  streaming through the actual frontend/API origins.
- **No merchant selection yet.** No route or state selects a merchant or mode.
  Consumers pass `{ merchantId, mode }` explicitly until screens and routing
  for that exist.
- **Assistant jobs depend on backend capacity.** Job execution depends on the
  assistant backend capacity work, which is a separate, unfinished task.
  Polling is capped at about 15 minutes regardless.
- **Voice is unverified in browsers.** Voice has not been tried against the
  running assistant service or a real microphone. It requires:
  - AudioWorklet support;
  - the web origin in the assistant service's allowed origins;
  - a WSS `websocketUrl` when deployed.
- **No live backend run.** The checks below use a fake `fetch` with real
  contract schemas. They prove the client's behaviour, not the deployed API's.

## Tests and checks

```sh
pnpm --filter @software/web... build
pnpm --filter @software/web typecheck
pnpm --filter @software/web lint
pnpm --filter @software/web test
```

Tests live in `apps/web/tests/`. They cover:

- bearer/cookie transport, session binding, CSRF and idempotency headers, path encoding and string queries;
- error envelopes and `Retry-After`;
- contract mismatches, network failures and cancellation;
- 401 versus 403 handling and stale 401s;
- logout and late-response races;
- session, merchant and mode isolation, and placeholders;
- captured mutation scope, invalidation and `resubmit()` key reuse;
- renamed account and payout payloads, account default invalidation, and checkout
  origin updates through the combined checkout exports;
- cursor pagination;
- assistant polling termination;
- the voice socket lifecycle and PCM encoding.

Hook tests run under happy-dom. TanStack Query disables interval refetching
when `window` is absent, so the polling tests need a DOM.
