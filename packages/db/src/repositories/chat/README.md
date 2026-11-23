# Chat persistence

This feature repository owns durable chat requests and results in `chat_runs`.
It follows the same commands/queries/types layout as other feature repositories.

Queue transport, scheduling and delivery are shared through pg-boss and
`@atlas/infra`. This repository owns request ownership, encrypted data,
processing claims and recorded outcomes. It is not a generic job queue.

Runs are scoped by merchant (and user for reads); there is no test/live split.
Requests and results share one authenticated binding to the merchant, chat run,
user and session. See the [chat guide](../../../../../docs/chat.md).
