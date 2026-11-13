# Assistant persistence

This feature repository owns durable assistant requests and results stored in
`assistant_jobs`. It follows the same commands/queries/types layout as other
feature repositories. The database table and public API names are unchanged.

Queue transport, scheduling and delivery are shared through pg-boss and
`@software/infra`. This repository handles assistant request ownership, encrypted
data, processing claims and recorded outcomes. It is not a generic job queue.
