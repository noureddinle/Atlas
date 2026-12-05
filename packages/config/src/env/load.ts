import { type CheckoutConfig, checkoutEnvSchema } from "./checkout.js";
import { type EventBusConfig, eventBusEnvSchema } from "./event-bus.js";
import { type PaymentLinksConfig, paymentLinksEnvSchema } from "./payment-links.js";
import { type Config, type DatabaseConfig, databaseEnvSchema, envSchema } from "./schema.js";
import { type StorageConfig, storageEnvSchema } from "./storage.js";
import { type WebhooksConfig, webhooksEnvSchema } from "./webhooks.js";

export function getConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid environment:\n${issues.join("\n")}`);
  }

  const config = result.data;

  if (config.NODE_ENV === "production") {
    if (
      config.API_KEY_PEPPER === "0".repeat(64) ||
      config.BLIND_INDEX_KEY === "0".repeat(64) ||
      config.AI_SERVICE_SECRET.startsWith("local-only-") ||
      (config.CRYPTO_KEY_PROVIDER === "local" && config.ENCRYPTION_KEY === "0".repeat(64))
    ) {
      throw new Error(
        "Invalid environment: replace development secrets before running in production",
      );
    }

    if (new URL(config.WEB_ORIGIN).protocol !== "https:") {
      throw new Error("Invalid environment: production requires an HTTPS WEB_ORIGIN");
    }

    if (config.CRYPTO_KEY_PROVIDER !== "gcp-kms") {
      throw new Error("Invalid environment: production requires CRYPTO_KEY_PROVIDER=gcp-kms");
    }
  }

  return config;
}

export function getDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const result = databaseEnvSchema.safeParse(env);

  if (!result.success) {
    throw new Error("Invalid environment:\n  DATABASE_URL must be a PostgreSQL URL.");
  }

  return result.data;
}

export function getCheckoutConfig(env: NodeJS.ProcessEnv = process.env): CheckoutConfig {
  const result = checkoutEnvSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid checkout environment:\n${issues.join("\n")}`);
  }

  return result.data;
}

export function getPaymentLinksConfig(env: NodeJS.ProcessEnv = process.env): PaymentLinksConfig {
  const result = paymentLinksEnvSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid payment-link environment:\n${issues.join("\n")}`);
  }
  return result.data;
}

export function getStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig | undefined {
  const configured = Object.keys(storageEnvSchema.shape).some((field) => env[field] !== undefined);

  if (!configured) return undefined;

  const result = storageEnvSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid storage environment:\n${issues.join("\n")}`);
  }

  return result.data;
}

export function getEventBusConfig(
  env: NodeJS.ProcessEnv = process.env,
): EventBusConfig | undefined {
  if (env.EVENT_BUS_TOPIC === undefined) return undefined;

  const result = eventBusEnvSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid event bus environment:\n${issues.join("\n")}`);
  }

  return result.data;
}

export function getWebhooksConfig(env: NodeJS.ProcessEnv = process.env): WebhooksConfig {
  const result = webhooksEnvSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid webhooks environment:\n${issues.join("\n")}`);
  }

  if (result.data.NODE_ENV === "production" && result.data.PUBSUB_PUSH_AUTH !== "oidc") {
    throw new Error("Invalid webhooks environment: production requires PUBSUB_PUSH_AUTH=oidc");
  }

  return result.data;
}
