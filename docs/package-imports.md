# Workspace package imports

Atlas uses private pnpm workspace packages under `@atlas/*`. Packages expose ESM
JavaScript and TypeScript declarations through their root entry points. Build a
package and its workspace dependencies before starting a consumer.

```ts
import { getConfig } from "@atlas/config";
import { paymentsContract } from "@atlas/contract";
import type { PaymentResponse } from "@atlas/contract";
import { createDatabase, findUserById } from "@atlas/db";
import { FieldEncryptor, GcpKmsKeyProvider } from "@atlas/crypto";
import { JobQueue } from "@atlas/infra";
import { toMinor } from "@atlas/shared";
```

## Boundaries

- Declare direct runtime dependencies as `workspace:*` in the consuming package.
- Import from public package roots. Private `src/`, `dist/`, and repository subpaths
  are not supported public APIs; the package manifests define the actual exports.
- Use `import type` for type-only dependencies. Backend ESM source uses `.js`
  specifiers for relative imports.
- Inside a package, import implementation files directly. Outside an API feature,
  import its explicit `index.ts`; do not use a module's own barrel internally.
- Browser code may consume contract schemas and appropriate pure helpers. Database,
  configuration, cryptography, provider adapters, and runtime infrastructure remain
  server-side.

`contract` owns transport shapes, `db` persistence, `gateways` provider adapters,
`infra` runtime mechanisms, and application services business workflows. Neither
contracts nor infrastructure grant application authorization by themselves.

## Common commands

```bash
pnpm --filter @atlas/api add '@atlas/crypto@workspace:*'
pnpm --filter @atlas/api... build
pnpm --filter @atlas/contract --filter @atlas/api typecheck
```

The `...` filter includes the selected application's dependencies. Turbo's build
tasks also build dependencies first. Backend artifacts live under `dist/`; the web
application declares its `.next/` output separately.
