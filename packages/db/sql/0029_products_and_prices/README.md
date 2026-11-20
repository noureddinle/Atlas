# Products and prices migration

The explicit file list in
[0029_products_and_prices.ts](../../src/migrations/0029_products_and_prices.ts)
loads these files before submitting one SQL command in Kysely's migration
transaction. The migration is registered after `0028_refund_lifecycle`.

| Order | File                                           | Responsibility                                                                                 |
| ----- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1     | [01_products.sql](01_products.sql)             | Product records, display fields, scope, constraints and cursor index.                          |
| 2     | [02_product_prices.sql](02_product_prices.sql) | One-time prices, scoped product binding, positive amounts and per-product cursor index.        |
| 3     | [03_catalog_guards.sql](03_catalog_guards.sql) | Immutable identities and prices, automatic update timestamps and archive-only deletion policy. |

Products belong to a merchant and a test/live mode. The composite price foreign
key requires the same product, merchant and mode; a price cannot be moved to
another product or scope. Product IDs, merchant/mode and creation timestamps
are immutable. Price currency and unit amount are also immutable. Repricing
creates a new price ID. A product may have multiple price records.

Archive either record with `active = false`. This flag can be restored; archiving
a product does not overwrite its prices' individual flags. Checkout eligibility
must check both flags. Product details and metadata can be updated, while price
updates are limited to status and metadata. Guards set monotonic `updated_at`
values. Hard deletes are rejected so a price ID cannot be deleted and reused to
change its amount.

Prices are positive `BIGINT` minor units with uppercase three-letter currency
codes. This storage format does not expand the API's current MAD-only currency
contract. Product names are bounded to 200 characters, optional descriptions to
4000 and HTTPS image URLs to 2048. The API must perform full URL validation.
Metadata must be a JSON object with a serialized size of at most 16 KiB.

This migration adds no default price, recurring billing, repository methods,
public routes or checkout/payment-link references. Existing inline checkout
items remain untouched. Product-backed checkout integration must resolve prices
on the server and retain purchase snapshots independently of later catalogue
edits.

The migration contains only `up`, following the recent development migrations.
Apply it through the normal migration CLI when ready, then regenerate database
types before implementing repositories. Schema application and code generation
are separate steps from adding and compiling the migration files.
