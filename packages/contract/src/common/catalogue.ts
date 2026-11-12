import { z } from "zod";
import { technicalMetadataSchema } from "./metadata.js";

export const CatalogueNameSchema = z
  .string()
  .min(1)
  .refine(
    (value) => value.trim().length > 0 && [...value].length <= 200 && !/\p{Cc}/u.test(value),
    "Name must contain 1-200 characters without controls",
  );

export const CatalogueDescriptionSchema = z
  .string()
  .min(1)
  .refine(
    (value) => [...value].length <= 4000 && !value.includes("\0"),
    "Description must contain 1-4000 characters without NUL",
  );

export const CatalogueMetadataSchema = technicalMetadataSchema();

export type CatalogueName = z.infer<typeof CatalogueNameSchema>;
export type CatalogueDescription = z.infer<typeof CatalogueDescriptionSchema>;
export type CatalogueMetadata = z.infer<typeof CatalogueMetadataSchema>;
