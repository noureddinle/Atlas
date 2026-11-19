import { type ApiKey, type ApiKeyTarget, type DatabaseClient, findApiKeyById } from "@atlas/db";
import { AppError } from "@atlas/shared";

export async function loadApiKey(db: DatabaseClient, target: ApiKeyTarget): Promise<ApiKey> {
  const key = await findApiKeyById(db, target);

  if (!key) {
    throw new AppError("not_found", "API key not found.");
  }

  return key;
}
