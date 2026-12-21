import { z } from "zod";
import { AWS_KMS_KEY_ARN_RE, awsRegionSchema, inAwsRegion } from "./aws.js";

const keyHex = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/, "Must be 32 bytes encoded as 64 hex characters");

/** The envelope key alone: enough for a process that only encrypts or decrypts fields. */
export const encryptionKeyEnvSchema = z.discriminatedUnion("CRYPTO_KEY_PROVIDER", [
  z.object({
    CRYPTO_KEY_PROVIDER: z.literal("local"),
    ENCRYPTION_KEY: keyHex,
  }),
  z
    .object({
      CRYPTO_KEY_PROVIDER: z.literal("aws-kms"),
      AWS_KMS_KEY_ARN: z
        .string()
        .regex(
          AWS_KMS_KEY_ARN_RE,
          "Must be a full AWS KMS key ARN: arn:aws:kms:<region>:<account-id>:key/<key-id>",
        ),
      AWS_REGION: awsRegionSchema.optional(),
    })
    .refine((value) => inAwsRegion(value.AWS_REGION, value.AWS_KMS_KEY_ARN), {
      path: ["AWS_KMS_KEY_ARN"],
      message: "Must be a key in AWS_REGION",
    }),
]);

export const cryptoEnvSchema = z
  .object({
    API_KEY_PEPPER: keyHex,
    BLIND_INDEX_KEY: keyHex,
  })
  .and(encryptionKeyEnvSchema);
