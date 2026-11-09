import { z } from "zod";

const header = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !/[\r\n]/.test(value), {
      message: "Email headers must fit on one line",
    });

/** Validated before encryption and after decryption; never enqueue this in plaintext. */
export const EmailMessageSchema = z.object({
  from: header(320),
  to: header(254),
  subject: header(200),
  text: z.string().min(1).max(16_384),
  expiresAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), {
    message: "Invalid email expiry",
  }),
});

export type EmailMessage = z.infer<typeof EmailMessageSchema>;
