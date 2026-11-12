# Prices

This repository manages `product_prices` through the public `prices` domain.
Every read and write requires merchant, mode, and product scope. Amounts use
`bigint`; the API validates MAD and converts decimal strings at its boundary.

- `columns.ts` and `types.ts`: explicit row projections and command/query inputs.
- `validation.ts`: shared billing primitives, positive BIGINT amounts, mutually
  exclusive one-time/recurring terms, metadata limits, and list filters.
- `queries.ts`: scoped ID lookup and cursor pagination, including archived rows.
- `context.ts`: parent eligibility checks, row locks, and transactional auditing.
- `commands.ts`: create a price, replace its metadata, or change its active flag.
- `index.ts`: the repository's public exports.

The caller owns each transaction and must roll back thrown errors. Writes lock
merchant, product, optional plan, then price. Creation and reactivation require
an eligible merchant and active product/optional plan. Metadata updates can edit
archived parents; archiving remains available for ineligible merchants.

One-time prices may reference a plan for lifetime offers. Recurring prices
require day/week/month/year intervals and an integer count from 1 through 365.
The amount, currency, parent bindings, and billing terms are immutable. Create
another price to reprice an offer; database guards also enforce immutability.

Status replays do not add audit entries or change timestamps. Public request
idempotency belongs to the API's existing transaction wrapper. Archiving changes
sale availability and preserves existing subscription and invoice references.
