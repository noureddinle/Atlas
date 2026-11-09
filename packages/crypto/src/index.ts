// Errors

// API keys
export {
  ApiKeyHasher,
  type ApiKeyMode,
  type ApiKeyType,
  type GeneratedApiKey,
  type ParsedApiKey,
  parseApiKey,
} from "./api-keys.js";
// Blind indexes
export {
  BlindIndexer,
  type BlindIndexerOptions,
  type Normalizer,
  normalizers,
} from "./blind-index.js";
// Constant-time comparison
export { safeEqual } from "./compare.js";
export { assertInput, CryptoError, type CryptoErrorCode } from "./errors.js";
// Field encryption (envelope) + key providers
export {
  type CiphertextInfo,
  type DataKeyCacheOptions,
  type EncryptOptions,
  FieldEncryptor,
  type FieldEncryptorOptions,
  paymentProviderCredentialsContext,
} from "./field-encryption.js";
// Hashing / HMAC / key derivation
export { type DigestEncoding, deriveKey, hmacSha256, hmacSha256Raw, sha256 } from "./hmac.js";
export { createConfiguredKeyProvider, type KeyProviderConfiguration } from "./keys/configure.js";
// The optional KMS SDK is loaded lazily when the provider performs an operation.
export {
  GcpKmsKeyProvider,
  type GcpKmsKeyProviderOptions,
  type KmsClientLike,
} from "./keys/gcp-kms.js";
export { LocalKeyProvider, type LocalKeyProviderOptions } from "./keys/local.js";
export type { KeyProvider, WrappedKey } from "./keys/types.js";
// Display masking
export { maskEmail, maskPhone, maskRib, maskTail } from "./mask.js";
// Passwords
export {
  DEFAULT_PASSWORD_POLICY,
  PasswordHasher,
  type PasswordHasherOptions,
  type PasswordPolicy,
} from "./passwords.js";
// Randomness & IDs
export {
  generateId,
  generateNumericCode,
  randomBase62,
  randomBytes,
  randomToken,
} from "./random.js";
// Tokens & OTP
export {
  createSecretToken,
  hashSecretToken,
  OtpService,
  type SecretToken,
  verifySecretToken,
} from "./tokens.js";
// Webhook signatures
export {
  DEFAULT_TOLERANCE_SECONDS,
  generateWebhookSecret,
  type SignedWebhook,
  type SignWebhookInput,
  signWebhook,
  type VerifyWebhookInput,
  verifyWebhook,
  WEBHOOK_SIGNATURE_HEADER,
  type WebhookVerification,
  webhookSecretEncryptionOptions,
} from "./webhooks.js";
