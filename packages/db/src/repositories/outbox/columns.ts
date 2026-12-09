import type { Database } from "../../client/types.js";

export const outboxEventColumns = [
  "id",
  "merchant_id",
  "type",
  "data",
  "source_occurred_at",
  "published_at",
  "created_at",
] as const satisfies readonly (keyof Database["events"])[];
