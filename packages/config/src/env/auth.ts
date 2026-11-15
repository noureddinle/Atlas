import { z } from "zod";

const sessionTtlSeconds = z.coerce.number().int().min(1).max(2_592_000);

export const authEnvSchema = z
  .object({
    AUTH_SESSION_IDLE_TTL_SECONDS: sessionTtlSeconds.default(1_800),
    AUTH_SESSION_ABSOLUTE_TTL_SECONDS: sessionTtlSeconds.default(86_400),
    AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  })
  .superRefine((value, context) => {
    if (value.AUTH_SESSION_IDLE_TTL_SECONDS > value.AUTH_SESSION_ABSOLUTE_TTL_SECONDS) {
      context.addIssue({
        code: "custom",
        path: ["AUTH_SESSION_IDLE_TTL_SECONDS"],
        message: "Must not exceed AUTH_SESSION_ABSOLUTE_TTL_SECONDS",
      });
    }
  });

export type AuthConfig = z.infer<typeof authEnvSchema>;
