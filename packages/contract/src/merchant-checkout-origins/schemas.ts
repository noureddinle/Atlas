import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { HttpUrlSchema } from "../common/text.js";

// biome-ignore lint/suspicious/noControlCharactersInRegex: URL input must reject control characters.
const ORIGIN_PATTERN = /^https?:\/\/[^/?#@*\\\s\u0000-\u001f\u007f]+\/?$/i;
const MAX_ORIGIN_BYTES = 2048;
const encoder = new TextEncoder();

export const CheckoutOriginSchema = HttpUrlSchema
  .regex(
    ORIGIN_PATTERN,
    "Checkout origin must not contain credentials, paths, queries, fragments or wildcards",
  )
  .refine((value) => {
    try {
      const url = new URL(value);

      return (
        encoder.encode(value).byteLength <= MAX_ORIGIN_BYTES &&
        encoder.encode(url.origin).byteLength <= MAX_ORIGIN_BYTES &&
        !url.hostname.includes("*")
      );
    } catch {
      return false;
    }
  }, "Checkout origin must contain a valid host within 2048 UTF-8 bytes");

export type CheckoutOrigin = z.infer<typeof CheckoutOriginSchema>;

export const MerchantCheckoutOriginSchema = z
  .strictObject({
    id: UuidSchema,
    merchantId: UuidSchema,
    mode: EnvironmentModeSchema,
    origin: CheckoutOriginSchema.refine(
      (value) => URL.canParse(value) && new URL(value).origin === value,
      "Checkout origin must be canonical",
    ),
    active: z.boolean(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine(
    (value) => value.mode !== "live" || value.origin.startsWith("https://"),
    {
      message: "Live checkout origins must use HTTPS",
      path: ["origin"],
    },
  );

export type MerchantCheckoutOrigin = z.infer<typeof MerchantCheckoutOriginSchema>;