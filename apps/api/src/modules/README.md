# API modules

Each directory is a feature module (or, for `crypto`, an infrastructure module).
`customers` is the reference layout. `app/routes.ts` mounts the feature routes and
is the source of truth for their registration order. `app/services.ts` constructs
the services. Configured service factories in
`bootstrap/` bind shared clients, queue producers and deployment-specific policies.

## File responsibilities

- `index.ts`: explicit public exports. The only entry point for code outside the module.
- `routes.ts`: registers `@software/contract` routes and binds them to handlers.
- `handlers.ts`: translates Fastify requests/replies (params, headers, status codes) to
  service calls.
- `service.ts`: small factory that constructs dependencies, builds the operation groups
  and returns the service object. Exports `create<Name>Service`, `<Name>Service` and
  `<Name>ServiceOptions`.
- `reads.ts`: read operations (`create<Name>ReadService`).
- `writes.ts`: mutations (`create<Name>WriteService`): idempotency, fresh authorization,
  transactions, audit logs.
- `mappers.ts`: database/domain values to existing contract DTOs.
- `access.ts`: module-specific actor/scope and authorization helpers.
- `validation.ts`: identifier, cursor and body parsing that maps to `validation_error`.
- `errors.ts`: domain error to `AppError` mapping.
- `resources.ts`: shared "load or 404" lookups used by both reads and writes.
- `encryption.ts`: field encryption contexts and AAD for the module's data.
- `types.ts`: types shared by several files in the module.

Only create a file when the module has that responsibility. Read-only modules
(`audit-logs`, `ledger`, `settlements`, `wallets`) have `reads.ts` and no `writes.ts`.
A helper used by a single file stays private in that file.

Transport schemas and DTO types come from `@software/contract`; database access from
`@software/db`. Feature modules do not define their own transport schemas.

## Public exports

`index.ts` exports, where they exist:

- `<name>Routes` and `type <Name>RoutesOptions`
- `create<Name>Service`, `type <Name>Service` and `type <Name>ServiceOptions`

Anything else is exported only when another module or a composition root uses it,
for example `toUserDto` (auth), `toSessionDto` (sessions), `toPaymentDto` (customers),
`createCustomerEncryption` (checkout), the payments/payouts read services and the
assistant factories (`bootstrap/assistant.ts`). Do not add a global barrel for all
modules.

## Import rules

- Across modules, import from the target's `index.js`:
  `import { createUsersService, usersRoutes } from "./modules/users/index.js";`
- Shared layers are also imported through their index: `../../middleware/index.js`,
  `../../idempotency/index.js`, `../../clients/index.js`.
- Inside a module, import sibling files directly. Never import the module's own
  `index.js` from its implementation files.
- Runtime imports flow from `service.ts` to its parts. A part may import a type from
  `service.ts` or `types.ts` with `import type`.
- `verbatimModuleSyntax` is enabled: `import { type X }` still loads the module at
  runtime, so type-only imports must use `import type`.
- Use NodeNext `.js` specifiers. No path aliases.
- Shared authorization primitives (`requireMerchantAccess`, `lockMerchantAccess`,
  `requireVerifiedUser`, `lockVerifiedUser`) live in `middleware/merchant-membership.ts`
  and are exported from `middleware/index.ts`, because middleware and many modules
  depend on them.

## Workflow and infrastructure exceptions

- `auth`: `service.ts` composes `sessions.ts`, `registration.ts`, `passwords.ts` and
  `verification.ts` over a shared `runtime.ts`. `email.ts` schedules auth emails and is
  exported for `app/runtime.ts`.
- `callbacks`: `receipts.ts` holds the receive workflow (signature verification, storage,
  transactional enqueue). `validation.ts` checks the raw body, and `parser.ts` keeps the
  body as an unparsed buffer for signature verification.
- `assistant`: `conversations.ts` (chat, voice tokens) and `tool-calls.ts` (signed tool
  callback) sit on top of `access.ts`, `grants.ts` and `tools.ts`. The configured service
  is assembled in `bootstrap/assistant.ts`.
- `checkout`: `service.ts` composes `merchant.ts`, `public.ts`, `payments.ts` and
  `links.ts`; `origins/` manages approved merchant return domains. Both resources
  are exported through `checkout/index.ts` and keep separate database tables and
  authorization rules. `bootstrap/checkout.ts` supplies URLs, redirect-origin reads
  and the configured provider resolver. Its authenticator is wired into the shared
  access middleware. See `checkout/README.md`.
- `webhooks`: `service.ts` composes `endpoints.ts` and `deliveries.ts`. See
  `webhooks/README.md`.
- `payments`: `events` uses its own read factory (`createPaymentEventsReadService`), so the
  shared `PaymentsReadService` used by the assistant keeps its `list`/`get` shape.
- `payment-links`, `refunds`: `mappers.ts` provides a DTO-mapper factory because mapping
  needs configuration (public base URL) or a database lookup (currency).
- `payouts`: `events.ts` appends public snapshots. New requests enqueue processing
  and outbox publication in the business transaction; cancellations append a
  snapshot and publication wakeup. Replays produce no extra jobs or events.
- `crypto`: infrastructure only. `create.ts` builds crypto utilities from an injected
  key provider; `types.ts` defines its ports. Configuration lives in
  `bootstrap/crypto.ts`, with no HTTP layer.

See `bootstrap/README.md` for required public URL configuration, job producers and
the `configureIntegrations` composition hook. Provider adapters and payout fees
are explicit injected policies; missing policies return unavailable errors.
