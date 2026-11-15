import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import {
  AcknowledgedResponseSchema,
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { SessionParamsSchema } from "./requests.js";
import { SessionListResponseSchema } from "./responses.js";

export const sessionsContract = {
  list: {
    method: "GET",
    url: "/v1/sessions",
    config: { access: { kind: "session" } },
    schema: {
      operationId: "sessionsList",
      tags: ["sessions"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: SessionListResponseSchema },
    },
  },
  revoke: {
    method: "DELETE",
    url: "/v1/sessions/:sessionId",
    config: { access: { kind: "session" } },
    schema: {
      operationId: "sessionsRevoke",
      tags: ["sessions"],
      summary: "Revoke",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: SessionParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        202: AcknowledgedResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
