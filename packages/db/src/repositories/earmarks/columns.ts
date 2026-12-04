import type { Database } from "../../client/types.js";

export const earmarkColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "currency",
  "name",
  "amount_minor",
  "target_amount_minor",
  "archived_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["earmarks"])[];

export const earmarkEventColumns = [
  "id",
  "merchant_id",
  "earmark_id",
  "event_type",
  "actor",
  "name",
  "amount_minor",
  "target_amount_minor",
  "archived_at",
  "created_at",
] as const satisfies readonly (keyof Database["earmark_events"])[];
