# Chat persistence

This feature repository owns durable chat requests and results in `chat_runs`.
It follows the same commands/queries/types layout as other feature repositories.

Queue transport, scheduling and delivery are shared through pg-boss and
`@software/infra`. This repository owns request ownership, encrypted data,
processing claims and recorded outcomes. It is not a generic job queue.

Migration `0051_chat_runs_naming` preserves existing rows and encrypted bytes.
See [the chat upgrade guide](../../../../../docs/chat.md) for compatibility and
coordinated rollout details.
