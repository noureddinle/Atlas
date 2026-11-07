import { type Static, Type } from "@sinclair/typebox";

export const HealthResponseSchema = Type.Object(
  { status: Type.Literal("ok") },
  { additionalProperties: false },
);
export type HealthResponse = Static<typeof HealthResponseSchema>;
