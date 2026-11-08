import { serializerCompiler, validatorCompiler } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";

/** Use Zod for both sides of every route's HTTP boundary. */
export function configureValidation(app: FastifyInstance) {
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
}
