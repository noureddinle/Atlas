# Subscriptions

Subscriptions store scoped recurring invoice schedules. They begin pending with
an active recurring price, active product, optional active plan, and an eligible
customer in the same merchant, mode, and currency.

- `commands.ts`: create subscriptions, update tax settings or technical metadata, and apply
  explicit internal billing status changes. Pausing clears the next invoice
  time; resuming requires an explicit schedule.
- `cancellations.ts`: cancel immediately or set/clear end-of-period cancellation.
  Repeating an already applied cancellation does not append another audit entry.
- `periods.ts`: advance an active subscription into its contiguous next period
  using an expected previous period start. Price and quantity changes apply at
  that boundary. Scheduled cancellation prevents advancement.
- `queries.ts`: scoped reads, cursor pages, and transaction-bound due selections
  for billing or cancellation, including paused scheduled cancellations.

The caller owns transactions and must roll back thrown errors. Mutations lock
the merchant before the subscription and any dependent rows. Due selections
also acquire the merchant lock first and use `FOR UPDATE SKIP LOCKED`; process
and advance/cancel selected rows before committing. Workers for the same
merchant serialize through that parent lock.

The application calculates UTC calendar boundaries from the stable
`billing_anchor_at`; this repository validates dates and prevents overlapping,
skipped, stale, or canceled-period advancement. Invoice creation for a period
and its advancement should share a transaction in the renewal coordinator.

Archiving an existing price or plan prevents new subscription purchases but
does not rewrite existing recurring terms. Continuing with an unchanged price
does not revalidate its sale availability; selecting a new price does.

Calculated subscriptions store their resolved default rate for future invoices.
An omitted default is copied from merchant settings only when calculation is
activated; later merchant defaults do not rewrite recurring terms. PATCH omission
preserves metadata and tax settings, and explicit null clears the default.
Switching a calculated subscription back to manual tax is forbidden.

`createSubscriptionInvoice` uses the subscription's saved tax configuration and
validates selected active rates for each new invoice. The worker freezes the
merchant's current fiscal profile in encrypted billing details at issuance.
Existing draft recovery uses that draft's own tax settings; issued invoices are
never repriced. Pending subscriptions activate after payment, and the renewal
coordinator waits for payment before creating the next period's invoice.

Status changes are internal billing operations. They do not authorize a charge,
confirm payment, grant product access, or implement a renewal worker.
