import { z } from "zod";
import { accountOnboardingEnvSchema } from "./account-onboarding.js";
import { authEnvSchema } from "./auth.js";
import { cryptoEnvSchema } from "./crypto.js";
import { emailEnvSchema } from "./email.js";
import { feesEnvSchema } from "./fees.js";
import { httpEnvSchema } from "./http.js";
import { redisEnvSchema } from "./redis.js";

const httpUrl = z
  .url()
  .refine(
    (value) => ["http:", "https:"].includes(new URL(value).protocol),
    "Must be an HTTP(S) URL",
  );

const postgresUrl = z
  .url()
  .refine(
    (value) => ["postgres:", "postgresql:"].includes(new URL(value).protocol),
    "Must be a PostgreSQL URL",
  );

export const databaseEnvSchema = z.object({
  DATABASE_URL: postgresUrl,
});

export type DatabaseConfig = z.infer<typeof databaseEnvSchema>;

export const serviceEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export const envSchema = z
  .object({
    DATABASE_URL: postgresUrl,
    JOB_QUEUE_DATABASE_ROLE: z
      .string()
      .regex(
        /^[a-z_][a-z0-9_]{0,62}$/,
        "Must be a lowercase PostgreSQL role name of 1–63 characters",
      )
      .optional(),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    AI_SERVICE_URL: httpUrl,
    AI_SERVICE_SECRET: z
      .string()
      .regex(/^[!-~]{32,256}$/, "Must contain 32–256 printable ASCII characters without spaces"),
    CHAT_TOOL_SIGNING_KEY: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/, "Must be 32 bytes encoded as 64 hex characters"),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    WEB_ORIGIN: httpUrl.refine(
      (value) => new URL(value).origin === value,
      "Must be one exact origin without a trailing slash",
    ),
  })
  .and(cryptoEnvSchema)
  .and(emailEnvSchema)
  .and(redisEnvSchema)
  .and(authEnvSchema)
  .and(httpEnvSchema)
  .and(feesEnvSchema)
  .and(accountOnboardingEnvSchema);

export type Config = z.infer<typeof envSchema>;

export const jobQueueEnvSchema = z.object({
  JOB_QUEUE_DATABASE_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]{0,62}$/, "Must be a lowercase PostgreSQL role name of 1–63 characters")
    .optional(),
});
