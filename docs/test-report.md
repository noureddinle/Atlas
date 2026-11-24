**Atlas test report — 24 November 2026**

All 2,293 tests passed across 179 test files and ten TypeScript workspace packages. There were zero failures and zero skipped tests.

The run used Node 22.23.5, PostgreSQL 16.15, Redis 7.4.12 and Vitest 5.1.0. PostgreSQL, Redis, migration, queue and HTTP integration tests were enabled. Packages and test files ran sequentially against disposable local services.

| Package        |    Passed | Test files |
| -------------- | --------: | ---------: |
| API            |     1,184 |         76 |
| Worker         |       214 |         17 |
| Contract       |       297 |         33 |
| Database       |       180 |         18 |
| Infrastructure |       169 |         20 |
| TypeScript SDK |        56 |          3 |
| Crypto         |        88 |          5 |
| Config         |        53 |          3 |
| Shared         |        26 |          2 |
| Gateways       |        26 |          2 |
| **Total**      | **2,293** |    **179** |

Added 13 test files and two shared fixture modules. The added coverage checks:

- Recovery payload versions, strict cursor validation, timestamps, UUIDs and rejection of unrelated or private fields.
- PostgreSQL selection of stale payments and refunds, timestamp boundaries, terminal-state exclusion, required metadata, page limits and UUID pagination.
- Recovery sweeps, per-resource deduplication, continuation cursors, queue/database failures and cancellation.
- Conditional consumer registration and startup/minute scheduling for every combination of payment, payout and refund adapters.
- Claim commit before provider I/O, recovery using the original instruction, unknown outcomes, refund result binding and event persistence failures.
- A real PostgreSQL-to-pg-boss flow that queues the expected merchant/resource IDs while preserving stored payment and refund state.
- SDK origin and merchant restrictions, request encoding, idempotency keys, timeout/cancellation behavior, response validation, API errors and Retry-After handling.

The new test files are:

| File                                                                                            | Purpose                                                        |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [Worker registration](../apps/worker/tests/bootstrap/money-recovery.test.ts)                    | Configured consumers, unique definitions and shutdown          |
| [Recovery sweeps](../apps/worker/tests/modules/recovery.test.ts)                                | Pages, deduplication, cursors and failure handling             |
| [Payment processing](../apps/worker/tests/modules/payments/processing.test.ts)                  | Commit order and recovery after uncertain submission           |
| [Refund processing](../apps/worker/tests/modules/refunds/processing.test.ts)                    | Instruction binding, outcomes and reservation safety           |
| [Processing handlers](../apps/worker/tests/modules/money-handlers.test.ts)                      | Retry classification, publication and delayed refund follow-up |
| [Recovery integration](../apps/worker/tests/modules/money-recovery.integration.test.ts)         | Actual database selectors through durable queue insertion      |
| [Job contracts](../packages/contract/tests/jobs/recovery.test.ts)                               | Fresh and continuation payload validation                      |
| [Database input validation](../packages/db/tests/repositories/recovery.validation.test.ts)      | Invalid inputs fail before querying                            |
| [Database recovery integration](../packages/db/tests/repositories/recovery.integration.test.ts) | Actual PostgreSQL filtering and pagination                     |
| [Queue integration](../packages/infra/tests/queue/recovery.integration.test.ts)                 | Queue isolation, deduplication and persisted schedules         |
| [SDK configuration](../sdks/ts/tests/config.test.ts)                                            | Safe origins, credentials, merchant IDs and timeouts           |
| [SDK responses](../sdks/ts/tests/response.test.ts)                                              | JSON, money strings, safe errors and retry delays              |
| [SDK transport](../sdks/ts/tests/transport.test.ts)                                             | Merchant scope, idempotency, cancellation and network errors   |

Updated existing tests to follow the current contracts. This fixes stale test/live fixtures, obsolete API-key prefixes and encryption-format expectations, merchant isolation, invoice numbering, Redis keys and notification channel assumptions. Billing event tests now cover invoice/subscription payloads, zero-total issuance, state mismatches, cancellation, repeated past-due checks and outbox failures.

The unchanged baseline had 178 failing cases, 33 cases blocked by failed suite setup, and no SDK tests. Those failures were reproduced before the changes, including the opt-in integration suites.

The only production code change fixes the existing module-boundary violation: [checkout invoice creation](../apps/api/src/modules/checkout/invoices.ts) imports invoice encryption through the [invoice module index](../apps/api/src/modules/invoices/index.ts).

| Validation                               | Result                                                                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace tests                          | Passed: 2,293; failed: 0; skipped: 0                                                                                                     |
| Package builds under Node 22             | 10/10 passed                                                                                                                             |
| Package typechecks, including tests      | 10/10 passed                                                                                                                             |
| Biome on all 52 changed TypeScript files | Passed with no diagnostics                                                                                                               |
| Git whitespace check                     | Passed                                                                                                                                   |
| Repository-wide Biome                    | Still fails on 30 existing formatting errors and 3 existing import/export ordering errors; the unchanged baseline has the same 33 errors |

Tests used disposable services and synthetic provider adapters. The development database was not changed. Live CMI/provider execution and settlement acceptance remain unverified.

To reproduce the test execution, use Node 22 and migrated disposable PostgreSQL/Redis services. Point DATABASE_URL and every applicable integration-test variable at those services:

```bash
atlas_test_database_url='<disposable PostgreSQL URL>'
atlas_test_redis_url='<disposable Redis URL>'

for atlas_var in DATABASE_URL DB_TEST_ADMIN_DATABASE_URL \
  INFRA_TEST_DATABASE_URL INFRA_TEST_ADMIN_DATABASE_URL \
  AUTH_TEST_ADMIN_DATABASE_URL CHECKOUT_TEST_ADMIN_DATABASE_URL \
  PAYMENTS_TEST_ADMIN_DATABASE_URL PAYOUTS_TEST_ADMIN_DATABASE_URL \
  REFUNDS_TEST_ADMIN_DATABASE_URL CHAT_TEST_DATABASE_URL; do
  export "$atlas_var=$atlas_test_database_url"
done

for atlas_var in REDIS_URL INFRA_TEST_REDIS_URL \
  INFRA_CONCURRENCY_TEST_REDIS_URL CHAT_TEST_REDIS_URL \
  API_RATE_LIMIT_TEST_REDIS_URL PLANS_TEST_REDIS_URL \
  PRICES_TEST_REDIS_URL PRODUCTS_TEST_REDIS_URL; do
  export "$atlas_var=$atlas_test_redis_url"
done

atlas_node="$(command -v node)"
atlas_vitest="$PWD/node_modules/vitest/vitest.mjs"
pnpm -r --workspace-concurrency=1 exec \
  "$atlas_node" "$atlas_vitest" run --no-file-parallelism
```
