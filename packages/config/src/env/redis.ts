import { z } from "zod";

export const redisEnvSchema = z.object({
  REDIS_URL: z
    .url()
    .refine(
      (value) => ["redis:", "rediss:"].includes(new URL(value).protocol),
      "Must be a Redis URL",
    )
    .optional(),
});
