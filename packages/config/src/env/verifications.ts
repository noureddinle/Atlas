import { z } from "zod";

const providerEnvironments = {
  Sandbox: {
    apiUrl: "https://api.voveid.net",
    webUrl: "https://web.voveid.net",
    environment: "sandbox",
  },
  Production: {
    apiUrl: "https://api.voveid.com",
    webUrl: "https://web.voveid.com",
    environment: "production",
  },
} as const;

export const verificationEnvSchema = z
  .object({
    VERIFICATION_PROVIDER: z.enum(["disabled", "mock", "vove"]).default("disabled"),
    VOVE_API_KEY: z.string().min(1).optional(),
    VOVE_PUBLIC_KEY: z.string().min(1).optional(),
    VOVE_WEBHOOK_SECRET: z.string().min(1).optional(),
    VOVE_API_URL: z.url().optional(),
    VOVE_WEB_URL: z.url().optional(),
    VOVE_ENVIRONMENT: z.enum(["Sandbox", "Production"]).default("Sandbox"),
    VOVE_KYB_FLOW_ID: z.string().min(1).optional(),
    VOVE_KYC_FLOW_ID: z.string().min(1).optional(),
    KYB_POLICY_JSON: z.string().min(1).max(65536).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.VERIFICATION_PROVIDER === "mock" && c.VOVE_ENVIRONMENT === "Production") {
      ctx.addIssue({
        code: "custom",
        path: ["VERIFICATION_PROVIDER"],
        message: "The mock provider produces sandbox evidence only",
      });
    }
    if (c.VERIFICATION_PROVIDER === "vove")
      for (const key of ["VOVE_API_KEY", "VOVE_PUBLIC_KEY", "VOVE_WEBHOOK_SECRET"] as const) {
        if (!c[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: "Required for VOVE verification",
          });
      }
    const selected = providerEnvironments[c.VOVE_ENVIRONMENT];
    for (const [key, expected] of [
      ["VOVE_API_URL", selected.apiUrl],
      ["VOVE_WEB_URL", selected.webUrl],
    ] as const) {
      if (c[key] !== undefined && c[key] !== expected)
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "Must match the selected VOVE environment",
        });
    }
  })
  .transform((c) => {
    const selected = providerEnvironments[c.VOVE_ENVIRONMENT];
    return {
      ...c,
      VOVE_API_URL: selected.apiUrl,
      VOVE_WEB_URL: selected.webUrl,
      providerEnvironment: selected.environment,
    };
  });
export type VerificationConfig = z.infer<typeof verificationEnvSchema>;
export function getVerificationConfig(env: NodeJS.ProcessEnv = process.env): VerificationConfig {
  const parsed = verificationEnvSchema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      `Invalid verification environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  return parsed.data;
}
