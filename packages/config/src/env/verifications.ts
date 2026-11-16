import { z } from "zod";

export const verificationEnvSchema = z
  .object({
    VERIFICATION_PROVIDER: z.enum(["disabled", "mock", "vove"]).default("disabled"),
    VOVE_API_KEY: z.string().min(1).optional(),
    VOVE_PUBLIC_KEY: z.string().min(1).optional(),
    VOVE_WEBHOOK_SECRET: z.string().min(1).optional(),
    VOVE_API_URL: z.literal("https://api.voveid.net").default("https://api.voveid.net"),
    VOVE_WEB_URL: z.literal("https://web.voveid.net").default("https://web.voveid.net"),
    VOVE_ENVIRONMENT: z.literal("Sandbox").default("Sandbox"),
    VOVE_KYB_FLOW_ID: z.string().min(1).optional(),
    VOVE_KYC_FLOW_ID: z.string().min(1).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.VERIFICATION_PROVIDER === "vove")
      for (const key of ["VOVE_API_KEY", "VOVE_PUBLIC_KEY", "VOVE_WEBHOOK_SECRET"] as const) {
        if (!c[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: "Required for VOVE sandbox verification",
          });
      }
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
