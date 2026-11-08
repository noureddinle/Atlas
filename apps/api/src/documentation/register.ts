import swagger from "@fastify/swagger";
import type { FastifyInstance } from "fastify";
import { openApiOptions } from "./options.js";

export async function registerDocumentation(
  app: FastifyInstance,
): Promise<void> {
  await app.register(swagger, openApiOptions);
}