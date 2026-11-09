import { z } from "zod";

/** Only this encrypted envelope is stored in the email queue. */
export const EncryptedEmailJobSchema = z.object({
  version: z.literal(1),
  id: z
    .string()
    .regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      "Invalid email job identity",
    ),
  ciphertext: z.string().min(1).max(65_536),
});

export type EncryptedEmailJob = z.infer<typeof EncryptedEmailJobSchema>;
