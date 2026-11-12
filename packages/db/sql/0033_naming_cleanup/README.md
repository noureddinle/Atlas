# Plan and checkout origin naming

This migration renames `product_plans` to `plans` and
`merchant_checkout_origins` to `checkout_origins`. It also renames their
constraints, indexes, triggers, and the plan identity function.

The subscription price guard is replaced with the same validation against
`plans`. Prices retain their existing `plan_id` foreign keys and product,
merchant, and mode bindings.

The original migration IDs and SQL files describe the schema at that point in
history. Existing databases advance through this migration; fresh databases run
the same sequence. Table rows, IDs, timestamps, and foreign keys are preserved.

New audit writes use `plan.*` / `plan:<id>` and
`checkout_origin.*` / `checkout_origin:<id>`. Audit repository reads normalize
the previous action and target names without rewriting historical audit rows.

Apply the migration before starting the renamed application code:

```sh
pnpm db:migrate
pnpm db:codegen
```
