import { getStorageConfig, type StorageConfig } from "@atlas/config";
import { createR2Storage, type ObjectStorage } from "@atlas/infra";

export function createConfiguredStorage(
  config: StorageConfig | undefined = getStorageConfig(),
): ObjectStorage | undefined {
  if (!config) return undefined;

  return createR2Storage({
    accountId: config.R2_ACCOUNT_ID,
    bucket: config.R2_BUCKET,
    accessKeyId: config.R2_ACCESS_KEY_ID,
    secretAccessKey: config.R2_SECRET_ACCESS_KEY,
    ...(config.R2_TIMEOUT_MS === undefined
      ? {}
      : { timeoutMs: config.R2_TIMEOUT_MS }),
  });
}