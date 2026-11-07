import { type Config, envSchema } from "./schema.js";

export function getConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Deliberately exclude received values: validation errors must never print secrets.
    throw new Error(
      `Invalid environment:\n${result.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`).join("\n")}`,
    );
  }
  if (
    result.data.NODE_ENV === "production" &&
    (result.data.ENCRYPTION_KEY === "0".repeat(64) ||
      result.data.AI_SERVICE_SECRET.startsWith("local-only-"))
  )
    throw new Error(
      "Invalid environment: replace development secrets before running in production",
    );
  return result.data;
}
