import { type ApiKey, type ApiKeyTarget, type DatabaseClient, findApiKeyById } from "@software/db";
import { AppError } from "@software/shared";

export async function loadApiKey(db: DatabaseClient, target: ApiKeyTarget): Promise<ApiKey> {
  const key = await findApiKeyById(db, target);

  if (!key) {
    throw new AppError("not_found", "API key not found.");
  }

  return key;
}
