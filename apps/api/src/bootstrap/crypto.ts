import type { Config } from "@atlas/config";
import type { KeyProvider } from "@atlas/crypto";
import { type ApiCrypto, createApiCrypto } from "../modules/crypto/index.js";

/** The caller owns `keyProvider` and closes it at shutdown. */
export function createConfiguredApiCrypto(config: Config, keyProvider: KeyProvider): ApiCrypto {
  return createApiCrypto({
    apiKeyPepper: Buffer.from(config.API_KEY_PEPPER, "hex"),
    blindIndexKey: Buffer.from(config.BLIND_INDEX_KEY, "hex"),
    keyProvider,
  });
}
