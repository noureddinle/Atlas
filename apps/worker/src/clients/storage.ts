import { getStorageConfig, type StorageConfig } from "@atlas/config";
import { createS3Storage, type ObjectStorage } from "@atlas/infra";

export function createConfiguredStorage(
  config: StorageConfig | undefined = getStorageConfig(),
): ObjectStorage | undefined {
  if (!config) return undefined;

  return createS3Storage({
    region: config.AWS_REGION,
    bucket: config.S3_BUCKET,
    ...(config.S3_TIMEOUT_MS !== undefined ? { timeoutMs: config.S3_TIMEOUT_MS } : {}),
  });
}
