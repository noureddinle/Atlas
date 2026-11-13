# @software/contract

Browser-safe Zod schemas, inferred DTOs, endpoint definitions and access metadata
for auth, merchant operations, hosted checkout, integrations and the assistant.

Each feature separates `schemas.ts`, `requests.ts`, `responses.ts`, `routes.ts` and
`index.ts`, creating only files it needs. `common/` owns HTTP primitives;
`catalogue/` collects the declared surface for inspection and OpenAPI previews.

```ts
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { paymentsContract } from "@software/contract";
import type { CreatePaymentBody, PaymentResponse } from "@software/contract";

// Future handler registration: authentication, authorization and idempotency
// must already be configured before mounting this contract.
export const routes: FastifyPluginAsyncZod = async (app) => {
  // app.route({ ...paymentsContract.create, handler: createPaymentHandler });
};
```

Use named imports from `@software/contract` by default. The root barrel preserves
precise Fastify request/reply inference. Feature subpaths remain optional and expose
the same symbols and types. The catalogue intentionally uses a common route type
for inspection; it does not register handlers.

Money stays integer centime strings on the wire and `bigint` inside services.
Bodies and responses use strict objects; headers stay extensible. DTOs are explicit
safe projections, not database rows. Types use `z.infer` beside each schema. No
transforms, database clients, Node APIs, configuration loading or provider clients
belong in this package. Runtime handlers and OpenAPI export tooling live in `apps/api`.

`config.access` and OpenAPI security declarations document requirements; neither
performs authentication or authorization. Future routes must enforce them. The
running API still contains health/echo only. Payment provider outcomes and ledger mutations
are internal operations rather than merchant-facing endpoints.

Read [the contract guide](../../docs/api-contracts.md) for the full endpoint inventory,
wire conventions, auth decisions, security/service requirements and persistence gaps.

## Background jobs

`jobs/` owns job names, strict payload schemas and inferred payload types.
Assistant HTTP requests, polling responses and routes stay in `assistant/`;
`jobs/assistant/` contains only the process/recovery queue payload contracts.
`JobPayloadSchemas` covers every `JobName`; `JobPayload<Name>` derives its payload
from that registry. Import these contracts through `@software/contract`.

Subscription processing and checkout expiry use reference-free periodic wake-ups:

| Job name | Schema | Inferred type |
| --- | --- | --- |
| `process-subscriptions` | `ProcessSubscriptionsPayloadSchema` | `ProcessSubscriptionsPayload` |
| `expire-checkout-sessions` | `ExpireCheckoutSessionsPayloadSchema` | `ExpireCheckoutSessionsPayload` |

Both accept exactly `{ version: 1 }`. Their workers discover due subscriptions,
scheduled cancellations and expired checkouts from stored state. Queue settings,
processing and scheduling belong to shared infra and the worker application.

```sh
pnpm --filter @software/api... build
pnpm --filter @software/contract --filter @software/api typecheck
pnpm --filter @software/contract --filter @software/api test
pnpm --filter @software/api openapi:contracts
```

The preview writes `apps/api/openapi.contracts.json`. The existing `openapi:export`
command describes only implemented routes. Neither exporter needs a live database.
