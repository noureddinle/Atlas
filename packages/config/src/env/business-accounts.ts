import { z } from "zod";

/**
 * The partner that receives business account applications, opens Main and pot
 * accounts and executes transfers. Without it, applications are unavailable.
 */
export const businessAccountsEnvSchema = z.object({
  BUSINESS_ACCOUNT_PROVIDER_CODE: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/, "Must be a payment provider code")
    .optional(),
});

export type BusinessAccountsConfig = z.infer<typeof businessAccountsEnvSchema>;
