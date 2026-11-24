import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

export const DeleteStorageObjectPayloadSchema = z
  .strictObject({
    version: z.literal(1),
    merchantId: UuidSchema,
    fileId: UuidSchema,
    objectKey: z
      .string()
      .min(1)
      .max(1024)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
      .refine(
        (key) =>
          key === key.trim() &&
          key
            .split("/")
            .every((part) => part !== "" && part !== "." && part !== ".."),
        "Invalid storage object key",
      ),
  })
  .refine(
    ({ merchantId, objectKey }) =>
      objectKey.startsWith(`merchants/${merchantId.toLowerCase()}/`),
    {
      path: ["objectKey"],
      message: "Storage object must belong to the specified merchant",
    },
  );

export type DeleteStorageObjectPayload = z.infer<
  typeof DeleteStorageObjectPayloadSchema
>;