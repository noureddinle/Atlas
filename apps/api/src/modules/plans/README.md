# Plan caching

The API passes its existing runtime cache to `createPlansService`. One plan cache
adapter is shared between reads and writes; callers can omit `cache` to read
directly from PostgreSQL.

Detail and paginated list entries are scoped by merchant and parent product. The
key version was bumped when the test/live partition was removed, so earlier
entries are never read and simply expire. List keys also include the page size, active filter and cursor.
Cached DTOs are checked against their response schema and all scope identifiers.
Authorization, parent-product lookup and cursor ownership are checked in
PostgreSQL before any cache access, including cache hits.

Data expires within 30 seconds of being cached. Successful creates, updates,
status changes and authorized idempotent replays rotate the parent product's
plan-cache version after commit. This invalidates every detail and page variant
for that product without scanning Redis. Earlier in-flight loads can only fill
their old version. Version entries expire after five minutes and are recreated
before loading data. Other products and merchants retain their entries.

Redis errors become cache misses or skipped writes. If invalidation fails, an
existing entry can remain until its TTL expires. This cache serves catalogue
display data; billing, checkout and plan reactivation keep their database checks.

Run the focused unit tests:

```sh
pnpm --filter @atlas/api test tests/modules/plans/cache.test.ts tests/modules/plans/service.test.ts
```

Run the configured-client integration tests against a disposable Redis instance:

```sh
PLANS_TEST_REDIS_URL=redis://127.0.0.1:6379 pnpm --filter @atlas/api test tests/modules/plans/redis.integration.test.ts
```

Integration tests use a random merchant scope and remove only their own keys.
