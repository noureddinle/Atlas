# Price caching

The API passes its existing runtime cache to `createPricesService`. One price
cache adapter is shared between reads and writes. Callers can omit `cache` to
read directly from PostgreSQL.

Detail and paginated list entries are scoped by merchant and parent product. The
key version was bumped when the test/live partition was removed, so earlier
entries are never read and simply expire. List keys also include page size, active status, cursor, plan
and pricing type. Cached DTOs are checked against their response schema, scope,
filters and pagination. Amounts remain decimal strings, preserving bigint
precision for both one-time and recurring prices.

Authorization, parent-product lookup, plan-filter ownership and cursor ownership
are checked in PostgreSQL before any cache access, including cache hits.

Data expires within 30 seconds. Successful creates, metadata updates, status
changes and authorized idempotent replays rotate the product's price-cache
version after commit. This invalidates every detail and page variant without
scanning Redis. Earlier in-flight loads can only fill their old version. Version
entries expire after five minutes and are recreated before loading data. Other
products and merchants retain their entries.

Redis errors become cache misses or skipped writes. If invalidation fails, an
existing entry can remain until its TTL expires. This cache serves catalogue
display data; checkout, billing and price reactivation keep their database checks.

Run the focused unit tests:

```sh
pnpm --filter @atlas/api test tests/modules/prices/cache.test.ts tests/modules/prices/service.test.ts
```

Run the configured-client integration tests against a disposable Redis instance:

```sh
PRICES_TEST_REDIS_URL=redis://127.0.0.1:6379 pnpm --filter @atlas/api test tests/modules/prices/redis.integration.test.ts
```

Integration tests use a random merchant scope and remove only their own keys.
