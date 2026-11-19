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

## PostgreSQL and Redis

Use explicitly selected disposable local services. Some suites create and drop
uniquely named child databases and require `CREATEDB`; other suites use an already
migrated disposable database. Never point them at a shared application database.

| Setting | Consumer |
| --- | --- |
| `DB_TEST_ADMIN_DATABASE_URL` | Database migration tests and selected API integration fixtures |
| `INFRA_TEST_ADMIN_DATABASE_URL` | Shared PostgreSQL notification listener fixtures |
| `INFRA_TEST_REDIS_URL` | Scoped Redis notification/progress fixtures |
| `CHAT_TEST_DATABASE_URL` | Chat API/worker/pg-boss acceptance; use an already migrated disposable database |
| `CHAT_TEST_REDIS_URL` | Optional encrypted chat progress acceptance |
| `PAYMENTS_TEST_ADMIN_DATABASE_URL`, `CHECKOUT_TEST_ADMIN_DATABASE_URL` | Payment and public checkout SSE acceptance |
| `PAYOUTS_TEST_ADMIN_DATABASE_URL`, `REFUNDS_TEST_ADMIN_DATABASE_URL` | Reservation, completion and stream acceptance |

See [SSE verification](sse.md#verification-and-deployment) for focused commands.
Read a suite's environment gate and fixture setup before enabling it. Additional
repository/workflow suites document their own opt-in settings in the test files.

Migration acceptance covers empty-schema installation, the data-preserving
`chat_runs` rename, up/down/reapply behavior, constraints, and commit-bound hints.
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
