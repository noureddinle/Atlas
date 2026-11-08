import { apiContracts } from "@software/contract/catalogue";
import Fastify, { type FastifySchema } from "fastify";
import { registerOpenApi } from "../plugins/openapi.js";
import { configureValidation } from "../plugins/validation.js";

/** A specification preview. Never mount these placeholder handlers in the running API. */
export async function buildContractOpenApi() {
  const app = Fastify({ logger: false });
  configureValidation(app);
  try {
    await registerOpenApi(app);
    for (const contract of apiContracts) {
      const schema: FastifySchema = contract.schema;
      app.route({
        ...contract,
        schema,
        handler: async () => {
          throw new Error("Contract preview has no request handlers");
        },
      });
    }
    await app.ready();
    return app.swagger();
  } finally {
    await app.close();
  }
}
