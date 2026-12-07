import { isAbsolute } from "node:path";
import { z } from "zod";

const simulatorEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test"]).default("development"),
  ACCOUNT_ONBOARDING_PROVIDER_CODE: z.literal("simulator"),
  SIMULATOR_CALLBACK_SECRET: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, "Must be 32 bytes encoded as 64 hex characters"),
  SIMULATOR_FIXTURES_FILE: z
    .string()
    .min(1)
    .refine(isAbsolute, "Must be an absolute path shared by the worker and demo runner"),
});

export type SimulatorConfig = z.infer<typeof simulatorEnvSchema>;

/**
 * The local partner simulator is enabled only by ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator
 * and never in production; otherwise this returns undefined.
 */
export function getSimulatorConfig(
  env: NodeJS.ProcessEnv = process.env,
): SimulatorConfig | undefined {
  if (env.ACCOUNT_ONBOARDING_PROVIDER_CODE !== "simulator") return undefined;

  if (env.NODE_ENV === "production") {
    throw new Error("Invalid environment: the partner simulator is unavailable in production");
  }

  const result = simulatorEnvSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );

    throw new Error(`Invalid simulator environment:\n${issues.join("\n")}`);
  }

  return result.data;
}
