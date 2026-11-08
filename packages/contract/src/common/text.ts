import { z } from "zod";

export const DisplayNameSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/\S/)
  .refine(
    // biome-ignore lint/suspicious/noControlCharactersInRegex: names must not contain control characters
    (value) => !/[\u0000-\u001f\u007f]/.test(value),
    "Names must not contain control characters",
  );
export type DisplayName = z.infer<typeof DisplayNameSchema>;

export const EmailSchema = z.email().max(254);
export type Email = z.infer<typeof EmailSchema>;

export const PhoneSchema = z.string().regex(/^\+[1-9][0-9]{6,14}$/);
export type Phone = z.infer<typeof PhoneSchema>;

export const LocaleSchema = z.enum(["fr", "ar", "ary", "en"]);
export type Locale = z.infer<typeof LocaleSchema>;

export const HttpsUrlSchema = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain })
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }, "URLs must not contain credentials");
export type HttpsUrl = z.infer<typeof HttpsUrlSchema>;

export const HttpUrlSchema = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }, "URLs must not contain credentials");
export type HttpUrl = z.infer<typeof HttpUrlSchema>;
