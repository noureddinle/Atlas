import swagger from "@fastify/swagger";
import type { FastifyInstance } from "fastify";
import { createOpenApiOptions } from "./options.js";

export async function registerDocumentation(
  app: FastifyInstance,
  cookieName = "__Host-software-session",
): Promise<void> {
  await app.register(swagger, createOpenApiOptions(cookieName));
}
