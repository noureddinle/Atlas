# Atlas documentation

Atlas is a backend learning project. Start with the [project overview](../README.md)
for its learning goals and architecture. These guides explain the code, workflows
and local exercises; implementation details live with their owning modules.

## Start and contribute

| Guide                                     | Covers                                                             |
| ----------------------------------------- | ------------------------------------------------------------------ |
| [Local development](getting-started.md)   | Setup, PostgreSQL, merchant approval, workers, optional inference  |
| [Testing](testing.md)                     | Unit checks, opt-in integration suites, validation boundaries      |
| [Contributing](../CONTRIBUTING.md)        | Change workflow, package ownership, review expectations            |
| [Branding and compatibility](branding.md) | Atlas naming, stable historical identifiers, publishing boundaries |

## Architecture and behavior

| Guide                                             | Covers                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| [Architecture](architecture.md)                   | Applications, packages, transactions, security and provider boundaries |
| [Package imports](package-imports.md)             | Public workspace exports and dependency direction                      |
| [API contracts](api-contracts.md)                 | Mounted APIs, schemas, access metadata and OpenAPI                     |
| [Sessions](browser-sessions.md)                   | Opaque tokens, browser cookies, CSRF and revocation                    |
| [SSE](sse.md)                                     | Notifications, authorized snapshots, backpressure and reconnects       |
| [Chat](chat.md)                                   | Durable chat runs, shared job delivery and compatibility               |
| [KYB decisions](kyb-decisions.md)                 | Hosted verification, KYC ownership and versioned decision rules        |
| [Accounts and checkout](accounts-and-checkout.md) | Resource naming and historical compatibility                           |
| [Reusable architecture guide](plan.md)            | Docker, folders and SSE patterns for another project                   |

## Implementation references

- [API module conventions](../apps/api/src/modules/README.md)
- [API bootstrap](../apps/api/src/bootstrap/README.md)
- [Worker conventions](../apps/worker/src/modules/README.md)
- [Python chat service](../apps/chat/README.md)
- [Database](../packages/db/README.md)
- [Infrastructure runtime](../packages/infra/README.md)
- [Terraform](../terraform/README.md)
