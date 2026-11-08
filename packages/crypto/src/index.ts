// Errors
export { CryptoError, type CryptoErrorCode } from "./errors.js";

// Field encryption (envelope) + key providers
export {
  FieldEncryptor,
  type FieldEncryptorOptions,
  type EncryptOptions,
  type DataKeyCacheOptions,
  type CiphertextInfo,
} from "./field-encryption.js";
export type { KeyProvider, WrappedKey } from "./keys/types.js";
export { LocalKeyProvider, type LocalKeyProviderOptions } from "./keys/local.js";
// GcpKmsKeyProvider is exported from "@software/crypto/gcp-kms" so the KMS SDK stays optional.

// Blind indexes
export { BlindIndexer, normalizers, type BlindIndexerOptions, type Normalizer } from "./blind-index.js";

// Hashing / HMAC / key derivation
export { sha256, hmacSha256, hmacSha256Raw, deriveKey, type DigestEncoding } from "./hmac.js";

// Webhook signatures
export {
  signWebhook,
  verifyWebhook,
  generateWebhookSecret,
  WEBHOOK_SIGNATURE_HEADER,
  DEFAULT_TOLERANCE_SECONDS,
  type SignWebhookInput,
  type SignedWebhook,
  type VerifyWebhookInput,
  type WebhookVerification,
} from "./webhooks.js";

// API keys
export {
  ApiKeyHasher,
  parseApiKey,
  type ApiKeyType,
  type ApiKeyMode,
  type GeneratedApiKey,
  type ParsedApiKey,
} from "./api-keys.js";

// Passwords
export {
  PasswordHasher,
  DEFAULT_PASSWORD_POLICY,
  type PasswordPolicy,
  type PasswordHasherOptions,
} from "./passwords.js";

// Tokens & OTP
export {
  createSecretToken,
  hashSecretToken,
  verifySecretToken,
  OtpService,
  type SecretToken,
} from "./tokens.js";

// Randomness & IDs
export { randomBytes, randomToken, randomBase62, generateId, generateNumericCode } from "./random.js";

// Constant-time comparison
export { safeEqual } from "./compare.js";

// Display masking
export { maskTail, maskRib, maskEmail, maskPhone } from "./mask.js";
