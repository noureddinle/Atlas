import type { Database } from "../../client/types.js";

export const productColumns = [
  "id",
  "merchant_id",
  "mode",
  "name",
  "description",
  "image_url",
  "active",
  "metadata",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["products"])[];
