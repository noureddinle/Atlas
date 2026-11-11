import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import {
  DisplayNameSchema,
  EmailSchema,
  PhoneSchema,
} from "../common/text.js";

const MAX_CUSTOMER_METADATA_BYTES = 8 * 1024;
const encoder = new TextEncoder();

export const CustomerExternalReferenceSchema = z
  .string()
  .min(1)
  .refine(
    (value) => [...value].length <= 255,
    "Customer external reference must contain at most 255 characters",
  )
  .refine(
    (value) => !value.includes("\0"),
    "Customer external reference must not contain NUL",
  );

export type CustomerExternalReference = z.infer<
  typeof CustomerExternalReferenceSchema
>;

/** Technical metadata; supplied objects replace the stored object. */
export const CustomerMetadataSchema = z
  .record(z.string(), z.json())
  .refine(
    (value) =>
      encoder.encode(JSON.stringify(value)).byteLength <=
      MAX_CUSTOMER_METADATA_BYTES,
    "Customer metadata must serialize to at most 8192 UTF-8 bytes",
  );

export type CustomerMetadata = z.infer<typeof CustomerMetadataSchema>;

/** Base projection used by list and mutation responses. */
export const CustomerSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  externalReference: CustomerExternalReferenceSchema.nullable(),
  metadata: CustomerMetadataSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  anonymizedAt: TimestampSchema.nullable(),
});

export type Customer = z.infer<typeof CustomerSchema>;

/** Contact fields are decrypted by the service after authorization. */
export const CustomerDetailsSchema = CustomerSchema.extend({
  name: DisplayNameSchema.nullable(),
  email: EmailSchema.nullable(),
  phone: PhoneSchema.nullable(),
});

export type CustomerDetails = z.infer<typeof CustomerDetailsSchema>;