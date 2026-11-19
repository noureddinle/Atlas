# Contributing to Atlas

Read [the project scope](README.md), [local setup](docs/getting-started.md), and
[architecture](docs/architecture.md) before changing a workflow.

## Keep changes reviewable

1. Start from a branch and describe the concrete behavior being changed.
2. Update the owning feature's contract, implementation, consumers, and relevant
   documentation together.
3. Add a new registered migration for persistence changes. Preserve applied
   migrations, existing financial history, encrypted bindings, and durable queue
   identifiers unless a deliberate compatibility plan handles them.
4. Run focused tests first, then the affected builds/typechecks and integration
   checks. Record skipped or unavailable checks explicitly.
5. Describe the resulting behavior, validation, and material limitations in the PR.

## Code organization

- Keep transport schemas and inferred public types in `packages/contract`.
- Put persistence in feature repositories, runtime mechanisms in `infra`, and
  provider-specific network behavior in `gateways` or the owning client layer.
- Keep handlers thin; inject dependencies through the application composition root.
- Import `@atlas/*` packages through their public roots and API features through
  their explicit `index.ts`. See [import rules](docs/package-imports.md).
- Use integer minor units for money and decimal strings at JSON boundaries.
- Recheck authorization before replaying private responses and on every stream read.

Use [the testing guide](docs/testing.md) for commands and disposable fixtures.
Formatting follows `biome.json`; format only the files relevant to your change.

## Data and attribution

Use synthetic fixtures. Do not commit environment files, credentials, Terraform
state/plans, database exports, private provider payloads, or customer documents.
Keep third-party component and dependency notices intact. Provider fixtures must
be distinguished from a real integration or acceptance run.
