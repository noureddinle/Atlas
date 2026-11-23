# Local development

This guide runs Atlas locally for learning and experimentation. Its API, worker
and Python processes run independently; start only the parts needed for your
exercise. Client applications integrate from outside this repository.

## Requirements

- Node.js 22.12 or later within Node 22; `.nvmrc` selects Node 22.
- pnpm 10.28.2, pinned by the root `packageManager` field.
- Docker Compose for the local PostgreSQL service.
- Python 3.12 and uv for optional chat; the model servers require suitable hardware.

From a fresh checkout:

```bash
corepack enable
pnpm install --frozen-lockfile
```

## Backend configuration

For a fresh local environment, copy the example. Keep an existing `.env` and its
keys when upgrading: replacing an encryption key can make stored data unreadable.

```bash
cp .env.example .env
```

Fill only blank key values with independent local secrets. This command prints no
secret values and leaves already populated keys unchanged:

```bash
node --input-type=module <<'NODE'
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const file = '.env';
let text = readFileSync(file, 'utf8');
for (const key of ['AI_SERVICE_SECRET', 'ENCRYPTION_KEY', 'API_KEY_PEPPER',
  'BLIND_INDEX_KEY', 'CHAT_TOOL_SIGNING_KEY']) {
  text = text.replace(new RegExp(`^${key}=$`, 'm'), () => `${key}=${randomBytes(32).toString('hex')}`);
}
writeFileSync(file, text, { mode: 0o600 });
NODE
```

| Setting                    | Purpose                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| `DATABASE_URL`             | Explicit PostgreSQL target for migrations, API and workers       |
| `ENCRYPTION_KEY`           | Local field-encryption key; preserve it with existing data       |
| `API_KEY_PEPPER`           | API-key verification and related keyed runtime operations        |
| `BLIND_INDEX_KEY`          | Dedicated key for privacy-preserving lookups                     |
| `CHAT_TOOL_SIGNING_KEY`    | Scoped chat read-grant signatures                                |
| `AI_SERVICE_SECRET`        | Shared Fastify/worker/Python internal credential                 |
| `WEB_ORIGIN`               | One exact permitted browser origin, matching the external client |
| Checkout/payment-link URLs | Required HTTPS URL prefixes used to construct public links       |

The example's `atlas.example` hosts are reserved placeholders. API startup can
validate them, but they do not provide a reachable hosted checkout or callback.
Configure reachable HTTPS URLs and merchant-approved return origins to exercise
redirect flows. Checkout return origins must use HTTPS in every environment,
including local development. The internal chat URL is contacted when chat work is
requested.

## Database and API

The base Compose file starts PostgreSQL only. Its existing `software` database,
role and Compose project identifiers are retained for local-volume compatibility.

```bash
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:codegen
pnpm --filter @atlas/api... --filter @atlas/worker... build
pnpm --filter @atlas/api start
```

In another terminal:

```bash
curl --fail http://localhost:3000/health
curl --fail http://localhost:3000/health/db
```

Healthy responses contain `{"status":"ok"}`. Migrations require permission to
create the required schema objects/extensions. Run schema commands only against
your explicitly selected local database. Generated Kysely types are committed;
regenerate them when changing schema rather than editing them manually.

For source watching, replace `start` with `dev` after the initial dependency build.
The root `pnpm dev` builds and starts workspace watchers, so it also inherits the
configuration requirements of each selected application.

## Merchant data and approval

Each merchant has one financial dataset. There is no test/live partition: business
URLs have no mode segment (for example `/v1/merchants/:merchantId/payments`), and
requests and responses carry no `mode` field. Use a disposable local database for
experiments instead of a separate partition.

Financial operations require an approved merchant: API-key creation and
authentication, provider accounts, payments, checkout sessions, payment links and
payouts. Suspended and rejected merchants remain refused. Atlas has no public
approval endpoint, and sandbox KYB/KYC evidence never grants production approval,
so local exercises need a development merchant that you approve explicitly in your
selected local database:

```sql
-- Local development database only; never run this against shared or production data.
UPDATE merchants
SET status = 'approved', approved_at = coalesce(approved_at, statement_timestamp())
WHERE id = '<local merchant id>';
```

New API keys have the form `sk_<32 base62 characters>`. Synthetic payment gateways
such as `cmi_test` are resolved only when `NODE_ENV` is not `production`; they never
move real funds. Hosted verification keeps its separate `VOVE_ENVIRONMENT`
(`Sandbox` or `Production`) provenance.

### Rebuilding a development database

The project uses a single merchant dataset. Recreate disposable local databases
when adopting the current schema, then run `pnpm db:migrate`, `pnpm db:codegen`
and the build command above. Start the API, worker and Python chat service with
the same contracts. There are no old-mode payload adapters. See the
[database guide](../packages/db/README.md#single-merchant-dataset).

## Worker

The worker's default email transport requires `RESEND_API_KEY` at startup.
Sending authentication mail through the API also requires a verified `EMAIL_FROM`.
Configure your private email credential before starting the worker:

```bash
pnpm --filter @atlas/worker start
```

Tests inject synthetic transports. The normal entry point does not invent an email
sender or provider success. Payment/verification processing additionally needs the
configured adapters and policies for the workflow being exercised. Do not submit
real transactions to synthetic adapters.

## Optional chat and model services

From the repository root:

```bash
cp apps/chat/.env.example apps/chat/.env
uv sync --frozen --project apps/chat
```

The Python process loads the root `.env` and its service-specific `.env`. Reuse the
same `AI_SERVICE_SECRET` as the API/worker. Configure Gemma and Whisper endpoints,
then run from `apps/chat`:

```bash
uv run python -m src
```

Alternatively, the optional GPU Compose stack builds Python and its model servers:

```bash
docker compose --env-file .env -f compose.chat.yaml up -d --build
```

Its default model allocation uses two GPU device IDs. Review hardware, memory,
model access and configuration first. It is not required to exercise
database-backed API features. See [chat setup](../apps/chat/README.md).

## Useful commands

| Command                                       | Scope                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm --filter @atlas/api... build`           | API and its workspace dependencies                                     |
| `pnpm --filter @atlas/api typecheck`          | API source and test types after dependency builds                      |
| `pnpm build` / `pnpm typecheck` / `pnpm lint` | Whole-workspace checks for the TypeScript services and shared packages |
| `pnpm db:migrate`                             | Apply registered migrations to the configured database                 |
| `pnpm db:codegen`                             | Regenerate database types                                              |

Provider acceptance and cloud deployment are separate workflows. See
[testing](testing.md), [Terraform](../terraform/README.md), and
[branding compatibility](branding.md).
