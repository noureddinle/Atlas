import { z } from "zod";
import { CursorSchema } from "./identifiers.js";

/** Query values stay strings. Services parse the bounded limit explicitly. */
export const PaginationQuerySchema = z.strictObject({
  limit: z
    .string()
    .regex(/^(?:[1-9]|[1-9][0-9]|100)$/)
    .optional(),
  cursor: CursorSchema.optional(),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export function pageSchema<Item extends z.ZodType>(item: Item) {
  return z.strictObject({ items: z.array(item).max(100), nextCursor: CursorSchema.nullable() });
}
