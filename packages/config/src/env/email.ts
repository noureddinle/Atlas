import { z } from "zod";

export const emailEnvSchema = z.object({
  // Optional globally: migrations and read-only API startup do not need an email sender.
  EMAIL_FROM: z
    .string()
    .min(5)
    .max(320)
    .refine((value) => {
      if (/[\r\n,]/.test(value)) return false;
      const match = /^(?:[^<>]+<([^<>]+)>|([^<>]+))$/.exec(value);
      return z.email().safeParse((match?.[1] ?? match?.[2] ?? "").trim()).success;
    }, "Must be one sender email address, optionally with a display name")
    .optional(),
  RESEND_API_KEY: z
    .string()
    .min(16)
    .max(256)
    .regex(/^[\x21-\x7E]+$/)
    .optional(),
});
