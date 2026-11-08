# Workspace package imports

All libraries use the `@software` scope, ESM, compiled JavaScript entry points and
TypeScript declarations. Use named imports from package roots by default. Optional
public subpaths are available for focused modules and database repositories.

```ts
import { getConfig } from "@software/config";
import { paymentsContract } from "@software/contract";
import { createDatabase } from "@software/db";
import { findUserById } from "@software/db/repositories/users";
import { PasswordHasher, createSecretToken, LocalKeyProvider, type KeyProvider } from "@software/crypto";
import { GcpKmsKeyProvider } from "@software/crypto/keys/gcp-kms";
import { getGateway } from "@software/gateways";
import { toMinor } from "@software/shared";
```

| Package | Additional public subpaths |
| --- | --- |
| `@software/config` | `env`, `logging` |
| `@software/contract` | `common`, `catalogue`, each API feature such as `auth`, `payments`, `wallets`, `voice` |
| `@software/crypto` | `api-keys`, `blind-index`, `compare`, `errors`, `field-encryption`, `hmac`, `keys`, `keys/local`, `keys/gcp-kms`, `mask`, `passwords`, `random`, `tokens`, `webhooks` |
| `@software/db` | `client`, `repositories/<feature>` such as `repositories/users`, `repositories/payments` |
| `@software/gateways` | `acquirer`, `registry` |
| `@software/shared` | `errors`, `money`, `payments` |

Root named imports preserve the same types as feature imports. Database repositories
remain separate subpaths; the db root exports the client API. KMS remains an explicit
optional provider import. Every library also exports `package.json`. Existing public paths stay
available, including `@software/crypto/gcp-kms`. Crypto's former `@repo/crypto` name
is replaced by `@software/crypto`; no source consumer in this workspace uses the old
name. Update external/private consumers if they still use it.

`packages/infra` is the private `@software/infra` workspace placeholder. It contains
no implementation and deliberately exports no JavaScript module. Its old nonexistent
`index.js` entry and failing placeholder test are removed.

## Declare dependencies in the consuming app

A workspace package is importable from another workspace when the consumer declares
it in `dependencies`. Keep runtime dependencies direct and use `workspace:*`.
For example, when the API starts using crypto and gateways:

```sh
pnpm --filter @software/api add '@software/crypto@workspace:*' '@software/gateways@workspace:*'
```

Do not add every workspace package to every app. The web app can consume contract
schemas and shared helpers; config, db, crypto and gateways are server packages.
Do not import `packages/.../src`, `dist`, or private implementation files across
package boundaries. Use `import type` for types. No CommonJS build is declared.

## Build and development

Exports point to `dist`, so build a library and its workspace dependencies before
importing it. No TypeScript `paths` aliases or source-runtime conditions are needed.

```sh
pnpm install --frozen-lockfile
pnpm --filter @software/api... build
# Or build every implemented library:
pnpm -r --filter './packages/*' --if-present run build
```

Implemented libraries have consistent `build`, `dev`, `lint`, `typecheck` and `test`
scripts. Package-specific migration, codegen and watch commands are preserved.
The workspace targets Node 22; no runtime/dependency versions are upgraded here.
Crypto keeps its existing package-specific development dependencies.

The default crypto root does not import the Google Cloud KMS SDK. Install
`@google-cloud/kms` in the consuming server when using the KMS provider; its peer
dependency stays optional. Importing a provider does not make a cloud request.

The `files` lists include compiled output; db also includes its SQL migrations.
Explicit export maps expose public modules only. Source, tests and private adapter
helpers are not added as public entry points. See [Node package exports](https://nodejs.org/docs/latest-v22.x/api/packages.html#package-entry-points)
and the [pnpm workspace protocol](https://pnpm.io/workspaces#workspace-protocol-workspace).
