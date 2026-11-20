# Refund lifecycle migration

These SQL files form one migration, `0028_refund_lifecycle`. The migration entry
point is [0028_refund_lifecycle.ts](../../src/migrations/0028_refund_lifecycle.ts).
Its explicit file list controls execution order; files are read before the SQL is
assembled and executed as one command in the PostgreSQL migrator's transaction.

| Order | File                                                     | Responsibility                                                                                |
| ----- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1     | [01_refund_schema.sql](01_refund_schema.sql)             | Table locks, refund lifecycle columns, state constraints, and indexes.                        |
| 2     | [02_refund_transitions.sql](02_refund_transitions.sql)   | Immutable refund intent, legal transitions, submission references, and timestamps.            |
| 3     | [03_refund_accounting.sql](03_refund_accounting.sql)     | Refund budgets, payment totals, reservation journals, successful refunds, and exact releases. |
| 4     | [04_payment_transitions.sql](04_payment_transitions.sql) | Original payment receipt preservation, refund totals, statuses, and version increments.       |
| 5     | [05_payment_history.sql](05_payment_history.sql)         | Consecutive history versions and one linked event per successful managed refund.              |
| 6     | [06_payment_capture.sql](06_payment_capture.sql)         | Original capture journal validation through partial and full refunds.                         |
| 7     | [07_settlement_posting.sql](07_settlement_posting.sql)   | Original settlement routing, totals, and journal validation after refunds.                    |

The schema section acquires the locks before the function replacements execute.
The function sections replace existing functions; their existing triggers remain
attached. The migration is registered in `src/migrations/provider.ts` and runs
through the normal database migration command.

State constraints compare enum values as text so PostgreSQL 16 can apply this
migration in the same batch as migration 0016's enum additions. The recovery
index uses managed intent, a non-null processing timestamp and a null completion
journal. Recovery queries should include those predicates to use the index.
