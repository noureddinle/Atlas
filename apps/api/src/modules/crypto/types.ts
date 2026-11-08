import type {
  ApiKeyHasher,
  FieldEncryptor,
  KeyProvider,
} from "@software/crypto";

export interface ApiCryptoOptions {
  apiKeyPepper: Buffer;
  keyProvider: KeyProvider;
}

export interface ApiCrypto {
  apiKeyHasher: ApiKeyHasher;
  fieldEncryptor: FieldEncryptor;
}