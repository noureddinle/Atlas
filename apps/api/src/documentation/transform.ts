import { jsonSchemaTransform } from "@fastify/type-provider-zod";
import type { HttpContract } from "@software/contract";
import type { FastifySchema } from "fastify";

interface DocumentationSchema extends FastifySchema {
  response?: Record<string, Record<string, unknown>>;
  responseContentTypes?: HttpContract["schema"]["responseContentTypes"];
}

export const transformDocumentationSchema: typeof jsonSchemaTransform = (document) => {
  const transformed = jsonSchemaTransform(document);

  if (!transformed.schema) return transformed;

  const { responseContentTypes, ...schema } = transformed.schema as DocumentationSchema;

  if (!responseContentTypes) return transformed;

  const response = { ...schema.response };

  for (const [status, contentType] of Object.entries(responseContentTypes)) {
    if (contentType === undefined) continue;

    const payloadSchema = response[status];

    if (!payloadSchema) {
      throw new Error(`Missing response schema for status ${status}`);
    }

    response[status] = {
      description:
        typeof payloadSchema.description === "string" ? payloadSchema.description : "Response",
      content: {
        [contentType]: {
          schema: payloadSchema,
        },
      },
    };
  }

  return {
    ...transformed,
    schema: { ...schema, response },
  };
};
