import type { WebhooksConfig } from "@atlas/config";

export const testConfig = {
  DATABASE_URL: "postgresql://atlas:atlas@127.0.0.1:1/atlas",
  PORT: 3001,
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  CRYPTO_KEY_PROVIDER: "local",
  ENCRYPTION_KEY: "a".repeat(64),
  PUBSUB_PUSH_AUTH: "none",
} as const satisfies WebhooksConfig;
