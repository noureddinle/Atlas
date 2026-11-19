import type { ApiKeyHasher, BlindIndexer, FieldEncryptor, KeyProvider } from "@atlas/crypto";

export interface ApiCryptoOptions {
  apiKeyPepper: Buffer;
  blindIndexKey: Buffer;
  keyProvider: KeyProvider;
}

export interface ApiCrypto {
  apiKeyHasher: ApiKeyHasher;
  blindIndexer: BlindIndexer;
  fieldEncryptor: FieldEncryptor;
}
