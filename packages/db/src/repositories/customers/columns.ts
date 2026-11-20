import type { Database } from "../../client/types.js";

export const customerColumns = [
  "id",
  "merchant_id",
  "mode",
  "external_reference",
  "metadata",
  "created_at",
  "updated_at",
  "anonymized_at",
] as const satisfies readonly (keyof Database["customers"])[];

export const customerPrivateColumns = [
  ...customerColumns,
  "name_encrypted",
  "email_encrypted",
  "email_index",
  "phone_encrypted",
  "phone_index",
] as const satisfies readonly (keyof Database["customers"])[];
