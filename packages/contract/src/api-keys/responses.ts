import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { ApiKeySchema, ApiKeySecretSchema } from "./schemas.js";

export const ApiKeyResponseSchema = z.strictObject({ apiKey: ApiKeySchema });
export type ApiKeyResponse = z.infer<typeof ApiKeyResponseSchema>;

export const ApiKeyListResponseSchema = pageSchema(ApiKeySchema);
export type ApiKeyListResponse = z.infer<typeof ApiKeyListResponseSchema>;

export const CreateApiKeyResponseSchema = z.strictObject({
  apiKey: ApiKeySchema,
  secret: ApiKeySecretSchema,
});
export type CreateApiKeyResponse = z.infer<typeof CreateApiKeyResponseSchema>;
