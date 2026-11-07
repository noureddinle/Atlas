import { type Static, Type } from "@sinclair/typebox";

export const EchoBodySchema = Type.Object(
  {
    message: Type.String({ minLength: 1, maxLength: 1000 }),
  },
  { additionalProperties: false },
);
export type EchoBody = Static<typeof EchoBodySchema>;
export const EchoResponseSchema = EchoBodySchema;
export type EchoResponse = Static<typeof EchoResponseSchema>;
