import { GcpKmsKeyProvider } from "./gcp-kms.js";
import { LocalKeyProvider } from "./local.js";
import type { KeyProvider } from "./types.js";

export type KeyProviderConfiguration = { NODE_ENV: "development" | "test" | "production" } & (
  | { CRYPTO_KEY_PROVIDER: "local"; ENCRYPTION_KEY: string }
  | { CRYPTO_KEY_PROVIDER: "gcp-kms"; GCP_KMS_KEY_NAME: string }
);
/** Shared by API producers and workers so they use the same envelope keys. */
export function createConfiguredKeyProvider(config: KeyProviderConfiguration): KeyProvider {
  if (config.CRYPTO_KEY_PROVIDER === "gcp-kms")
    return new GcpKmsKeyProvider({ keyName: config.GCP_KMS_KEY_NAME });
  if (config.NODE_ENV === "production")
    throw new Error("Local encryption keys cannot be used in production.");
  return new LocalKeyProvider({
    keys: { local_v1: Buffer.from(config.ENCRYPTION_KEY, "hex") },
    currentKeyId: "local_v1",
    allowOutsideDev: true,
  });
}
