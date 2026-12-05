import { z } from "zod";

export const businessAccountsEnvSchema = z.object({
  BUSINESS_ACCOUNT_PROVIDER_CODE: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/, "Must be a payment provider code")
    .optional(),
});

export type BusinessAccountsConfig = z.infer<typeof businessAccountsEnvSchema>;
