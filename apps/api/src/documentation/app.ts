import Fastify, { type FastifyInstance } from "fastify";
import { registerAppRoutes } from "../app/routes.js";
import type { AppServices } from "../app/services.js";
import { configureValidation } from "../plugins/validation.js";
import { registerDocumentation } from "./register.js";

function documentationOnly(): never {
  throw new Error("The documentation app cannot execute requests or business services.");
}

function createDocumentationServices(): AppServices {
  const service = new Proxy({}, { get: () => documentationOnly });
  return new Proxy({} as AppServices, { get: () => service });
}

export async function createSdkDocumentationApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  configureValidation(app);
  app.addHook("onRequest", async () => documentationOnly());

  try {
    await registerDocumentation(app);
    await registerAppRoutes(app, createDocumentationServices(), documentationOnly);
    await app.ready();
    return app;
  } catch (error) {
    try {
      await app.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Could not close the documentation app.");
    }
    throw error;
  }
}
