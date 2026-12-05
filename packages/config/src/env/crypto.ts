import { z } from "zod";

const keyHex = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/, "Must be 32 bytes encoded as 64 hex characters");

/** The envelope key alone: enough for a process that only encrypts or decrypts fields. */
export const encryptionKeyEnvSchema = z.discriminatedUnion("CRYPTO_KEY_PROVIDER", [
  z.object({
    CRYPTO_KEY_PROVIDER: z.literal("local"),
    ENCRYPTION_KEY: keyHex,
  }),
  z.object({
    CRYPTO_KEY_PROVIDER: z.literal("gcp-kms"),
    GCP_KMS_KEY_NAME: z
      .string()
      .regex(
        /^projects\/[A-Za-z0-9_-]+\/locations\/[A-Za-z0-9_-]+\/keyRings\/[A-Za-z0-9_-]+\/cryptoKeys\/[A-Za-z0-9_-]+$/,
        "Must be a full Cloud KMS CryptoKey resource name",
      ),
  }),
]);

export const cryptoEnvSchema = z
  .object({
    API_KEY_PEPPER: keyHex,
    BLIND_INDEX_KEY: keyHex,
  })
  .and(encryptionKeyEnvSchema);
