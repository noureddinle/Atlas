import { z } from "zod";
import { TimestampSchema, UuidSchema } from "../common/index.js";

export const StorageFilePurposeSchema = z.enum(["voice", "invoice", "document"]);
export type StorageFilePurpose = z.infer<typeof StorageFilePurposeSchema>;

export const StorageFileStatusSchema = z.enum(["pending", "ready", "failed"]);
export type StorageFileStatus = z.infer<typeof StorageFileStatusSchema>;

export const StorageFileNameSchema = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (value) => value === value.trim() && !/[\\/]|\p{Cc}/u.test(value),
    "Filename must not contain surrounding whitespace, path separators or controls",
  );
export type StorageFileName = z.infer<typeof StorageFileNameSchema>;

export const StorageFileContentTypeSchema = z
  .string()
  .min(3)
  .max(255)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9!#$%&'*+.^_`|~-]*\/[A-Za-z0-9][A-Za-z0-9!#$%&'*+.^_`|~-]*(?:;[\x20-\x7E]+)?$/,
    "Use a content type such as application/pdf or audio/webm;codecs=opus",
  )
  .refine((value) => value === value.trim(), "Content type must not have surrounding whitespace");
export type StorageFileContentType = z.infer<typeof StorageFileContentTypeSchema>;

export const StorageFileSizeSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export type StorageFileSize = z.infer<typeof StorageFileSizeSchema>;

export const StorageFileSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  purpose: StorageFilePurposeSchema,
  filename: StorageFileNameSchema,
  contentType: StorageFileContentTypeSchema,
  sizeBytes: StorageFileSizeSchema,
  status: StorageFileStatusSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type StorageFile = z.infer<typeof StorageFileSchema>;
