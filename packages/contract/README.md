# @software/contract

The shared HTTP boundary: TypeBox validation schemas, inferred TypeScript DTOs, methods, paths, headers, and response schemas. Backend handlers use these definitions directly. Browser code can import their types and schemas.

```text
src/
  common/     Error envelopes, HTTP header schemas, JSON money schemas
  health/     Health DTO and endpoint definitions
  echo/       Example request/response DTO and endpoint definition
  payments/   Payment status DTO; no payment endpoints yet
  index.ts    Public exports
```

For an endpoint feature, put body/params/query/response schemas and their `Static<typeof Schema>` types in `dto.ts`. Put method, path, and the request/response schema mapping in `routes.ts`. Export them through the feature's `index.ts` and its declared package subpath. Colocate schema tests in that feature folder.

```ts
// Fastify route module in apps/api: request.body and replies are inferred by TypeBox.
import { echoContract } from "@software/contract/echo";

app.route({
  ...echoContract,
  handler: async (request) => ({ message: request.body.message }),
});

// A browser caller can share the exact DTO without importing the API application.
import type { EchoBody, EchoResponse } from "@software/contract/echo";
```

Keep schemas JSON-compatible. Money uses integer centime strings at the HTTP boundary; calculations use `bigint` in `@software/shared/money`. Payment status values come from `@software/shared/payments`, which also owns transition rules. Domain error codes come from `@software/shared/errors`; their wire envelopes live here.

This package does not start a server, make requests, read environment variables, access a database, or implement domain behavior. Runtime handlers and error-to-HTTP mapping live in `apps/api`. The idempotency header describes validation only; replay and locking remain API implementation TODOs.

```sh
pnpm --filter @software/contract... build
pnpm --filter @software/contract typecheck
pnpm --filter @software/contract test
```
