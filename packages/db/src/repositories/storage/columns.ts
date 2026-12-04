import type { Database } from "../../client/types.js";

export const storageFileColumns = [
  "id",
  "merchant_id",
  "purpose",
  "filename",
  "content_type",
  "size_bytes",
  "status",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["storage_files"])[];

export const storageFilePrivateColumns = [
  ...storageFileColumns,
  "created_by_user_id",
  "object_key",
  "etag",
] as const satisfies readonly (keyof Database["storage_files"])[];
