import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { MerchantAuditLogListResponseSchema } from "./responses.js";

export const auditLogsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/audit-logs",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "auditLogsList",
      tags: ["audit-logs"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: MerchantAuditLogListResponseSchema },
    },
  },
} satisfies ContractGroup;
