import type { Database } from "../../client/types.js";

export const outboxEventColumns = [
  "id",
  "merchant_id",
  "mode",
  "type",
  "data",
  "published_at",
  "created_at",
] as const satisfies readonly (keyof Database["events"])[];
