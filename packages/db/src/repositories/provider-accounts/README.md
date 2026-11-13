# Provider accounts

`provider_accounts` stores a merchant's account with a payment provider, scoped by
`merchant_id`, `payment_provider_id` and `mode`. `payment_providers` remains the
provider catalog. Financial records pin this account through `provider_account_id`.

Create, activation and credential rotation use the caller's transaction. Lock
order remains merchant, payment provider, provider account. Credentials stay
separate from ordinary reads and retain their existing encryption context.

Migration `0040_provider_accounts_naming` renames the table and referencing columns
without copying rows or changing IDs. It refreshes SQL guard bodies and renames
constraints/indexes in place. Run it before starting the renamed API and worker.
Earlier migrations remain unchanged. Historical audit rows are normalized on read;
new writes use `provider_account` actions and targets.
