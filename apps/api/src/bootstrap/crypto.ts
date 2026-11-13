import type { Config } from "@software/config";
import { createConfiguredKeyProvider } from "../clients/index.js";
import { type ApiCrypto, createApiCrypto } from "../modules/crypto/index.js";

export function createConfiguredApiCrypto(config: Config): ApiCrypto {
  return createApiCrypto({
    apiKeyPepper: Buffer.from(config.API_KEY_PEPPER, "hex"),
    blindIndexKey: Buffer.from(config.BLIND_INDEX_KEY, "hex"),
    keyProvider: createConfiguredKeyProvider(config),
  });
}
