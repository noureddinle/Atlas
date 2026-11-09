import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { auditLogsContract } from "@software/contract";
import { createAuditLogsHandlers } from "./handlers.js";
import type { AuditLogsService } from "./service.js";

export interface AuditLogsRoutesOptions {
  service: AuditLogsService;
}

export const auditLogsRoutes:
  FastifyPluginAsyncZod<AuditLogsRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createAuditLogsHandlers(service);

    app.route({
      ...auditLogsContract.list,
      handler: handlers.list,
    });
  };