import {
  ApiKeyHasher,
  BlindIndexer,
  FieldEncryptor,
} from "@software/crypto";
import type { ApiCrypto, ApiCryptoOptions } from "./types.js";

export function createApiCrypto(
  options: ApiCryptoOptions,
): ApiCrypto {
  return {
    apiKeyHasher: new ApiKeyHasher(options.apiKeyPepper),
    blindIndexer: new BlindIndexer({
      key: options.blindIndexKey,
      version: "bi1",
    }),
    fieldEncryptor: new FieldEncryptor({
      keyProvider: options.keyProvider,
    }),
  };
}