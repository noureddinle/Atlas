import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { apiKeyColumns } from "./columns.js";

type ApiKeyRow = Selectable<Database["api_keys"]>;

export type ApiKey = Pick<ApiKeyRow, (typeof apiKeyColumns)[number]>;

export type ApiKeyPermission = ApiKeyRow["permissions"][number];

export type ApiKeyScope = Pick<ApiKeyRow, "merchant_id" | "mode">;

export interface ApiKeyTarget extends ApiKeyScope {
  api_key_id: string;
}

export type CreateApiKeyInput = ApiKeyScope &
  Pick<ApiKeyRow, "prefix" | "label" | "key_hash"> & {
    permissions: readonly ApiKeyPermission[];
    ttl_seconds: number;
  };

export interface AuthenticateApiKeyInput {
  key_hash: string;
  mode: ApiKeyRow["mode"];
  required_permission: ApiKeyPermission;
}

export interface ListMerchantApiKeysInput extends ApiKeyScope {
  limit?: number;
  after_api_key_id?: string;
}

export interface ApiKeyPage {
  items: ApiKey[];
  next_cursor: string | null;
}
