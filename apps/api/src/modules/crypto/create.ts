import {
  ApiKeyHasher,
  FieldEncryptor,
} from "@software/crypto";
import type {
  ApiCrypto,
  ApiCryptoOptions,
} from "./types.js";

export function createApiCrypto(
  options: ApiCryptoOptions,
): ApiCrypto {
  return {
    apiKeyHasher: new ApiKeyHasher(options.apiKeyPepper),
    fieldEncryptor: new FieldEncryptor({
      keyProvider: options.keyProvider,
    }),
  };
}