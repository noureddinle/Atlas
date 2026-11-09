import type {
  MerchantAuditLogListResponse,
  MerchantParams,
  PaginationQuery,
} from "@software/contract";
import type { FastifyRequest } from "fastify";
import type { AuditLogsService } from "./service.js";

export function createAuditLogsHandlers(
  service: AuditLogsService,
) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<MerchantAuditLogListResponse> {
    return service.list(request.auth, request.query);
  }

  return { list };
}

export type AuditLogsHandlers = ReturnType<
  typeof createAuditLogsHandlers
>;