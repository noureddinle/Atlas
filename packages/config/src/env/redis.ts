import { z } from "zod";

export const redisEnvSchema = z
  .object({
    REDIS_URL: z
      .url()
      .refine(
        (value) => value.startsWith("redis://") || value.startsWith("rediss://"),
        "Must be a Redis URL",
      )
      .optional(),
    REDIS_TLS_CA: z.string().trim().min(1).optional(),
    REDIS_TLS_SERVERNAME: z.string().trim().min(1).optional(),
  })
  .superRefine((value, context) => {
    for (const field of ["REDIS_TLS_CA", "REDIS_TLS_SERVERNAME"] as const) {
      if (value[field] !== undefined && !value.REDIS_URL?.startsWith("rediss://")) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "Requires REDIS_URL using rediss://",
        });
      }
    }
  });
