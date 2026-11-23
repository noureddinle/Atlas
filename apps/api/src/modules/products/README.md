# Product caching

The API runtime owns the optional Redis connection and passes its cache to
`createProductsService`. The service shares one product cache adapter between
reads and writes. Callers can omit `cache` to read directly from PostgreSQL.

Both detail and list reads authorize against PostgreSQL before looking in the
cache. List filters and cursor ownership are validated before cache access.
Keys isolate merchant, product ID, page size, active filter and cursor. The key
version was bumped when the test/live partition was removed, so earlier entries
are never read and simply expire. Cached responses are validated against their
contracts and scope.

Product data expires after at most 30 seconds from the cache write. A successful
create, update or status change rotates the merchant's cache version after
the database transaction commits. Authorized idempotent replays also rotate it.
This invalidates all detail and list variants without scanning Redis. A load
that started before the write can fill only its earlier version. Version keys
expire after five minutes; missing versions are recreated before database loads.

Redis failures are treated as cache misses or skipped writes. PostgreSQL remains
authoritative. If invalidation cannot reach Redis, existing data can remain until
its TTL expires. Cached active flags are display data; checkout and billing
eligibility continue to be checked by their database operations.

Run focused unit coverage:

```sh
pnpm --filter @atlas/api test tests/modules/products/cache.test.ts tests/modules/products/service.test.ts
```

Run the configured-client integration tests against a disposable Redis instance:

```sh
PRODUCTS_TEST_REDIS_URL=redis://127.0.0.1:6379 pnpm --filter @atlas/api test tests/modules/products/redis.integration.test.ts
```

The Redis tests use a random merchant scope and delete only their own keys.
