import type { Config } from "@software/config";
import {
  GcpKmsKeyProvider,
  type KeyProvider,
  LocalKeyProvider,
} from "@software/crypto";
import { createApiCrypto } from "./create.js";
import type { ApiCrypto } from "./types.js";

export function createConfiguredApiCrypto(
  config: Config,
): ApiCrypto {
  let keyProvider: KeyProvider;

  if (config.CRYPTO_KEY_PROVIDER === "local") {
    if (config.NODE_ENV === "production") {
      throw new Error(
        "Local encryption keys cannot be used in production.",
      );
    }

    keyProvider = new LocalKeyProvider({
      keys: {
        local_v1: Buffer.from(config.ENCRYPTION_KEY, "hex"),
      },
      currentKeyId: "local_v1",
      allowOutsideDev: true,
    });
  } else {
    keyProvider = new GcpKmsKeyProvider({
      keyName: config.GCP_KMS_KEY_NAME,
    });
  }

  return createApiCrypto({
    apiKeyPepper: Buffer.from(config.API_KEY_PEPPER, "hex"),
    keyProvider,
  });
}