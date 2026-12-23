# Testing Atlas

The test suites are part of the learning project: they demonstrate contract
validation, authorization, state transitions and behavior across process boundaries.

Use Node 22 and the pinned pnpm version. Build shared dependencies before testing
applications because workspace exports resolve compiled `dist/` artifacts.

## Fast feedback

```bash
pnpm --filter @atlas/api... --filter @atlas/worker... build
pnpm --filter @atlas/contract --filter @atlas/config --filter @atlas/shared \
  --filter @atlas/crypto --filter @atlas/db --filter @atlas/gateways \
  --filter @atlas/infra --filter @atlas/api --filter @atlas/worker test
```

These suites include contract validation, exact money handling, service behavior,
queue boundaries, authorization, SSE framing/lifecycle, and provider/client boundaries. Tests
requiring external services skip unless their explicit environment settings exist.
A passing run with skipped integration tests is not complete database acceptance.

For affected source/test types and repository-wide checks:

```bash
pnpm --filter @atlas/contract --filter @atlas/db --filter @atlas/infra \
  --filter @atlas/api --filter @atlas/worker typecheck
pnpm typecheck
pnpm lint
```

Whole-workspace commands cover the remaining TypeScript applications and shared
packages. Report a failing gate rather than replacing it with a narrower check.

Authorization coverage follows its owners: merchant membership/lock and billing
read checks live under `apps/api/tests/modules/merchants/access/`. HTTP middleware
coverage stays under `apps/api/tests/middleware/`. Run both after changing access
checks; the former exercises the helpers independently of the request pipeline.

Each merchant has one financial dataset, so fixtures use mode-less URLs and DTOs.
API keys, provider accounts, payments, checkout, payment links and payouts are
refused for merchants that are not approved; there is no test-mode bypass, so
financial fixtures create approved merchants explicitly. Synthetic `cmi_test`
gateways resolve only when `NODE_ENV` is not `production` (CI uses `test`).

Workflows that drive both the API and the worker live in `tests/workflows`
(`@atlas/workflow-tests`). Application test suites do not import another
application's source.

## Continuous integration

[The CI workflow](../.github/workflows/ci.yml) has five jobs:

- `typescript`: builds the workspace, checks lint and types, and runs tests without
  external-service settings.
- `python`: installs the chat service's locked uv environment on Python 3.12 and runs
  its pytest suite. It needs no model, search or merchant API credentials.
- `terraform`: checks formatting, validates both root configurations and runs the
  mocked, plan-only tests. It uses no AWS credentials and no remote state.
- `redis`: checks shared adapters, capacity leases, notifications, quotas and
  catalogue caches against a temporary Redis 7 service.
- `postgres`: applies migrations to a temporary PostgreSQL 16 database, then runs
  migration, repository, queue, notification, API and worker acceptance. This job
  also supplies Redis for the combined chat workflow and encrypted progress checks.

Integration jobs run after the TypeScript job. They set each suite's explicit
opt-in variables and invoke Vitest directly so Turbo's environment filtering does
not remove those settings. PostgreSQL test files run serially. Fixtures that need
`CREATEDB` use the service's admin database; transactional fixtures and chat use the
separate, freshly migrated `atlas_test` database. Credentials belong only to these
job-local services. No external provider or model credentials are required.

## PostgreSQL and Redis

Use explicitly selected disposable local services. Some suites create and drop
uniquely named child databases and require `CREATEDB`; other suites use an already
migrated disposable database. Never point them at a shared application database.

| Setting                                                                    | Consumer                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                             | Migrated disposable database for repository, VAT and worker financial fixtures  |
| `DB_TEST_ADMIN_DATABASE_URL`                                               | Database migration tests and selected API integration fixtures                  |
| `AUTH_TEST_ADMIN_DATABASE_URL`                                             | Browser-session and cookie acceptance in isolated child databases               |
| `INFRA_TEST_DATABASE_URL`                                                  | pg-boss queue fixtures in a uniquely named schema                               |
| `INFRA_TEST_ADMIN_DATABASE_URL`                                            | Shared PostgreSQL notification listener fixtures                                |
| `INFRA_TEST_REDIS_URL`                                                     | Scoped Redis notification/progress fixtures                                     |
| `INFRA_CONCURRENCY_TEST_REDIS_URL`                                         | Independent Redis clients exercising shared SSE capacity leases                 |
| `API_RATE_LIMIT_TEST_REDIS_URL`                                            | Redis-backed authentication, merchant and API-key quotas                        |
| `PRODUCTS_TEST_REDIS_URL`, `PLANS_TEST_REDIS_URL`, `PRICES_TEST_REDIS_URL` | Catalogue cache sharing and invalidation fixtures                               |
| `CHAT_TEST_DATABASE_URL`                                                   | Chat API/worker/pg-boss acceptance; use an already migrated disposable database |
| `CHAT_TEST_REDIS_URL`                                                      | Optional encrypted chat progress acceptance                                     |
| `PAYMENTS_TEST_ADMIN_DATABASE_URL`, `CHECKOUT_TEST_ADMIN_DATABASE_URL`     | Payment and public checkout SSE acceptance                                      |
| `PAYOUTS_TEST_ADMIN_DATABASE_URL`, `REFUNDS_TEST_ADMIN_DATABASE_URL`       | Reservation, completion and stream acceptance                                   |

To exercise the shared concurrency backend against a disposable local Redis:

```bash
: "${INFRA_CONCURRENCY_TEST_REDIS_URL:?Set a disposable local Redis URL}"
pnpm --filter @atlas/infra exec vitest run tests/concurrency
pnpm --filter @atlas/api exec vitest run \
  tests/http/sse/admission.test.ts tests/http/sse/capacity.test.ts \
  tests/bootstrap/sse.test.ts
```

The Redis suite uses unique key prefixes and real scripts across independent
clients. API policy/lifecycle tests use a memory backend and real local HTTP
connections; they do not establish deployed multi-instance or proxy behavior.

See [SSE verification](sse.md#verification-and-deployment) for focused commands.
Read a suite's environment gate and fixture setup before enabling it. Additional
repository/workflow suites document their own opt-in settings in the test files.

Migration acceptance covers empty-schema installation, the data-preserving
`chat_runs` rename, up/down/reapply behavior, constraints, and commit-bound hints.
Migration `0054_remove_env_mode` targets a rebuilt development database; its down
step requires rebuilding the previous schema.
Worker/API acceptance uses synthetic provider outcomes: money calculations and
SQL transitions are real within the fixture, while external transfers are not.

## Python

```bash
cd apps/chat
uv sync --frozen
uv run python -m pytest -q
```

Current stream tests use the actual ASGI routing/middleware with synthetic engines;
they do not start a real model server. Readiness of Gemma/Whisper, model access,
GPU capacity, voice capture and deployed proxy behavior need separate acceptance.

## Validation labels

Keep these results distinct in reports and PRs:

- Unit/contract tests.
- Typecheck and production builds for the named applications.
- PostgreSQL/Redis integration against disposable fixtures.
- Real provider/model acceptance using the configured environment.
- Deployed end-to-end acceptance, including browser authentication and proxy streaming.

Record the toolchain, checks run, skips and unresolved failures. Fixed historical
test counts in documentation are not a guarantee for a later checkout.
