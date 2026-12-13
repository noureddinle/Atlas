import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

export const IndexDocumentPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  fileId: UuidSchema,
});

export type IndexDocumentPayload = z.infer<typeof IndexDocumentPayloadSchema>;
