import { z } from "zod";

export const UuidSchema = z.uuid();
export type Uuid = z.infer<typeof UuidSchema>;

/** BIGSERIAL identifiers travel as strings, preserving values above Number.MAX_SAFE_INTEGER. */
export const SequenceIdSchema = z.string().regex(/^[1-9][0-9]{0,18}$/);
export type SequenceId = z.infer<typeof SequenceIdSchema>;

export const CursorSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/);
export type Cursor = z.infer<typeof CursorSchema>;
