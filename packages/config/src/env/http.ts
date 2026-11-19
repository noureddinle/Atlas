import { z } from "zod";

const proxyAddressSchema = z
  .union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])
  .refine((value) => {
    const separator = value.lastIndexOf("/");
    return separator === -1 || Number(value.slice(separator + 1)) > 0;
  }, "A /0 network cannot be trusted");

export const httpEnvSchema = z.object({
  API_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(120_000)
    .default(30_000),

  API_KEEP_ALIVE_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(120_000)
    .default(72_000),

  API_MAX_REQUESTS_PER_SOCKET: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(1_000),

  API_TRUSTED_PROXIES: z
    .string()
    .max(2_048)
    .optional()
    .transform((value) =>
      value?.trim()
        ? value.split(",").map((address) => address.trim())
        : [],
    )
    .pipe(z.array(proxyAddressSchema).max(32)),
});

export type HttpConfig = z.infer<typeof httpEnvSchema>;