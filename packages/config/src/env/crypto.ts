import { z } from "zod";

const keyHex = z.string().regex(
  /^[a-fA-F0-9]{64}$/,
  "Must be 32 bytes encoded as 64 hex characters",
);

export const cryptoEnvSchema = z.discriminatedUnion(
  "CRYPTO_KEY_PROVIDER",
  [
    z.object({
      CRYPTO_KEY_PROVIDER: z.literal("local"),
      API_KEY_PEPPER: keyHex,
      BLIND_INDEX_KEY: keyHex,
      ENCRYPTION_KEY: keyHex,
    }),
    z.object({
      CRYPTO_KEY_PROVIDER: z.literal("gcp-kms"),
      API_KEY_PEPPER: keyHex,
      BLIND_INDEX_KEY: keyHex,
      GCP_KMS_KEY_NAME: z.string().regex(
        /^projects\/[A-Za-z0-9_-]+\/locations\/[A-Za-z0-9_-]+\/keyRings\/[A-Za-z0-9_-]+\/cryptoKeys\/[A-Za-z0-9_-]+$/,
        "Must be a full Cloud KMS CryptoKey resource name",
      ),
    }),
  ],
);