# @atlas/contract

Browser-safe Zod schemas, inferred DTOs, endpoint definitions and access metadata
for auth, merchant operations, hosted checkout, integrations and the chat.

Each feature separates `schemas.ts`, `requests.ts`, `responses.ts`, `routes.ts` and
`index.ts`, creating only files it needs. `common/` owns HTTP primitives;
`catalogue/` collects the declared surface for inspection and OpenAPI previews.

```ts
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { paymentsContract } from "@atlas/contract";
import type { CreatePaymentBody, PaymentResponse } from "@atlas/contract";

// Future handler registration: authentication, authorization and idempotency
// must already be configured before mounting this contract.
export const routes: FastifyPluginAsyncZod = async (app) => {
  // app.route({ ...paymentsContract.create, handler: createPaymentHandler });
};
```

Use named imports from `@atlas/contract` by default. The root barrel preserves
precise Fastify request/reply inference. Feature barrels organize those exports;
external consumers use the package root. The catalogue intentionally uses a common route type
for inspection; it does not register handlers.

Money stays integer centime strings on the wire and `bigint` inside services.
Bodies and responses use strict objects; headers stay extensible. DTOs are explicit
safe projections, not database rows. Types use `z.infer` beside each schema. No
transforms, database clients, Node APIs, configuration loading or provider clients
belong in this package. Runtime handlers and OpenAPI export tooling live in `apps/api`.

`config.access` and OpenAPI security declarations document requirements; neither
performs authentication or authorization. Future routes must enforce them. The
running API registers its implemented modules separately. Payment provider outcomes and ledger mutations
are internal operations rather than merchant-facing endpoints.

Read [the contract guide](../../docs/api-contracts.md) for the full endpoint inventory,
wire conventions, auth decisions, security/service requirements and persistence gaps.

## Background jobs

`jobs/` owns job names, strict payload schemas and inferred payload types.
Chat HTTP requests, polling responses and routes stay in `chat/`;
`jobs/chat/` contains only the process/recovery queue payload contracts.
`JobPayloadSchemas` covers every `JobName`; `JobPayload<Name>` derives its payload
from that registry. Import these contracts through `@atlas/contract`.

Producers and consumers use one current payload schema per job, with `version: 1`
and merchant-scoped identifiers. Invalid payloads fail parsing and move to the
dead-letter queue. Old-mode payloads and renamed-field aliases are not accepted.

Subscription processing and checkout expiry use reference-free periodic wake-ups:

| Job name                   | Schema                                | Inferred type                   |
| -------------------------- | ------------------------------------- | ------------------------------- |
| `process-subscriptions`    | `ProcessSubscriptionsPayloadSchema`   | `ProcessSubscriptionsPayload`   |
| `expire-checkout-sessions` | `ExpireCheckoutSessionsPayloadSchema` | `ExpireCheckoutSessionsPayload` |

Both accept exactly `{ version: 1 }`. Their workers discover due subscriptions,
scheduled cancellations and expired checkouts from stored state. Queue settings,
processing and scheduling belong to shared infra and the worker application.

## Server-sent events

`chat/stream.ts`, `payments/stream.ts` and `checkout/stream.ts` own strict
public event envelopes and inferred types. Import them through `@atlas/contract`.
Snapshots reuse existing response schemas; chat progress adds provisional text
with an attempt and sequence. Stream error envelopes expose only `access_denied`
or `stream_unavailable`.

SSE route definitions mark successful responses as `text/event-stream` through
`responseContentTypes`; initial failures retain the existing JSON error schemas.
Framing, HTTP writes, authorization refresh and lifecycle handling belong to the
API/shared infra. See the [SSE guide](../../docs/sse.md) for endpoint paths,
closing states and reconnect rules.

## Checks

```sh
pnpm --filter @atlas/api... build
pnpm --filter @atlas/contract --filter @atlas/api typecheck
pnpm --filter @atlas/contract --filter @atlas/api test
```

Swagger describes the API's mounted routes through its registered documentation
plugin and `app.swagger()`. The catalogue lists the full declared surface and
does not mount routes. No OpenAPI export package scripts are currently defined.

## Merchant VAT

`tax-rates/` owns reusable rate definitions, exact percentage strings, nullable
rate selections, and frozen line tax values. A percentage of `"20.00"` means 20%;
each line supports one VAT rate. Calculation fields are immutable; updates only
change labels, descriptions, and active status.

Merchant fiscal fields are validated together through `taxProfile` on the existing
profile PATCH. Default rates use merchant-scoped tax-settings GET/PATCH routes.
The contracts declare access policies; handlers must enforce fresh authorization
and required mutation idempotency.

For invoice, checkout, link, and subscription inputs:

- On creation or activation of rate-based calculation, an omitted document default
  inherits the merchant default. An omitted selector on a replacement line inherits
  its containing document's default. PATCH omissions preserve stored settings.
- An explicit `null` disables tax; a UUID selects that rate in the current scope.
- A zero-percent rate is still a selected rate and requires its own line snapshot;
  explicit opt-out does not imply that the merchant is legally exempt.
- `taxCalculation: "rates"` opts into calculation while inheriting an omitted default.
- Providing a rate selector also opts into calculation. Omitting both calculation
  mode and selectors preserves the legacy manual flow.
- Manual invoice `taxMinor` remains supported for compatibility, but cannot be
  mixed with rate-based mode or any rate selection, including explicit `null`.
- Updates can opt into `rates`; reverting calculated documents to manual mode is
  rejected. Services must also check the stored mode when applying draft patches
  and line replacements.

Resolve defaults into stored document configuration. Subscription configuration
changes apply to future invoices; previously issued documents stay frozen.
Archived rates cannot be newly assigned or used to issue a new invoice. Eligibility
and merchant ownership require transactional service/database checks.

Calculated checkout requires quoted line items. Its `amountMinor` remains the
expected payable total; the service must calculate and verify it before charging.
Payment link amounts, including amounts submitted when opening a variable-price
link, are quoted prices: exclusive tax is added when producing the checkout quote,
and inclusive tax is extracted. Checkout collection for an existing invoice uses
the invoice's frozen payable total and must not apply tax a second time.

Merchant-facing checkout/link/subscription responses can omit tax configuration
for legacy data. A response declaring `rates` must include its resolved
`defaultTaxRateId`, including explicit `null`. Public checkout line items can carry
frozen tax details; payer requests never accept tax overrides.

Issued rate-based invoice details require a matching issuer fiscal snapshot in
the encrypted billing details. Historical manual snapshots remain readable.
Invoice totals subtract already-included VAT; line snapshots validate scope,
selection, discount allocation, and exact half-up amounts using integer arithmetic.

Tax-rate CRUD, merchant VAT profiles and merchant tax defaults are implemented in
the database and API. Invoices support calculated taxation, proportional discount
allocation, frozen line snapshots and encrypted issuer fiscal snapshots at issue.
Reads retain historical snapshots after rates are archived or merchant settings
change. These flows use migration 0036 without additional schema changes.

Migration 0038 stores checkout quotes and the resolved tax configuration on payment
links and subscriptions. New quotes calculate tax per line and persist frozen
snapshots, including zero rates. Checkout `amountMinor` is the payable total;
payment-link amounts are quoted prices before any exclusive tax. Public checkout
responses include the frozen totals and safe line-tax details. Collection uses
the saved payable amount even after a rate is archived.

Link and subscription defaults are copied once on activation. Omitted PATCH
fields preserve configuration and metadata; explicit null clears a default.
Renewals use the subscription's stored default and validate active rates before
issuing each new invoice. The worker freezes current issuer fiscal details in
the encrypted billing snapshot. Existing issued invoices and checkout quotes
retain their original values. Pending subscriptions still activate after payment,
and renewals wait for the preceding invoice to be paid.

## Invoice collection

The existing checkout creation route also accepts `{ invoiceId, walletId,
successUrl, cancelUrl }`, plus optional locale and expiry. Invoice collection
rejects client-supplied amounts, currency, customer IDs, lines and tax settings.
The server resolves an issued open/uncollectible invoice in the authenticated
merchant and quotes its remaining original capture balance. Zero-balance,
paid, draft and void invoices cannot create a new collection.

Checkout and payment responses expose their optional `invoiceId` for correlation.
The checkout is manual because its payable amount already includes the invoice's
frozen VAT. Archived rates and later merchant defaults do not reprice it. Existing
checkout hooks accept this input through their contract-derived types.

Only one unsettled payment may collect an invoice at a time. A failed/canceled
payment permits a fresh attempt; pending/unknown outcomes must recover the same
provider instruction. Stale quotes that exceed the remaining balance require a
new checkout. Authenticated callback capture, invoice receipt, subscription
activation, checkout completion and existing outbox events share one transaction.
Migration 0039 guards invoice-backed admissions and prevents voiding while a
payment may still succeed. This adds no tables or new queue jobs.
