# @software/contract

Browser-safe Zod schemas, inferred TypeScript DTOs, endpoint methods, paths, headers,
and response status mappings. Fastify handlers and browser callers share these
exports. Fastify adapters and OpenAPI export tooling live in `apps/api`.

```text
src/
  common/       Error envelopes, extensible HTTP headers, JSON money schemas
  health/       responses.ts, routes.ts, index.ts
  echo/         requests.ts, responses.ts, routes.ts, index.ts
  payments/     schemas.ts, index.ts
  index.ts      Public exports
```

Each feature owns its reusable objects/enums in `schemas.ts`, input schemas in
`requests.ts`, public output schemas in `responses.ts`, and HTTP definitions in
`routes.ts`. Create only the files the feature needs. `index.ts` only exports its
public API. Infer DTO types beside their schemas with `z.infer<typeof Schema>`;
do not duplicate shapes in handwritten interfaces or a global types file.

```ts
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { echoContract } from "@software/contract/echo";

export const routes: FastifyPluginAsyncZod = async (app) => {
  app.route({
    ...echoContract,
    handler: async (request) => ({ message: request.body.message }),
  });
};

// Browser code imports the same DTO without depending on Fastify or Node.
import type { EchoBody, EchoResponse } from "@software/contract/echo";
```

Use `z.strictObject` for bodies and public response DTOs: unknown fields fail
validation instead of silently disappearing or leaking. Headers use `z.looseObject`
because clients supply transport headers. Future query coercion must be explicit;
do not coerce JSON money into JavaScript numbers.

Keep schemas JSON-compatible so runtime validation and OpenAPI agree. Money is a
decimal integer string, timestamps are ISO strings, and calendar dates are
`YYYY-MM-DD`. Convert database `bigint` and `Date` values in API mappers. Avoid
transforms, codecs, `z.bigint`, or `z.date` in wire schemas.

`@software/shared` owns bigint money arithmetic, payment status values and
transition rules, and stable domain error codes. Their HTTP representations live
here. Never expose database rows or partner callback payloads as public DTOs.
Provider schemas belong with their adapters in `packages/gateways`.

This package does not load configuration, access the filesystem/database/network,
start a server, or implement business behavior. The idempotency header validates
format only; replay and locking remain API implementation TODOs.

```sh
pnpm --filter @software/contract... build
pnpm --filter @software/contract typecheck
pnpm --filter @software/contract test
pnpm --filter @software/api... build
pnpm --filter @software/api openapi:export
```

OpenAPI is generated from registered Fastify routes with the same Zod schemas.
The exporter uses synthetic configuration, opens no HTTP listener and executes no
SQL. Its default destination is `apps/api/openapi.json`.
