import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { EventParamsSchema } from "./requests.js";
import { EventListResponseSchema, EventResponseSchema } from "./responses.js";

export const eventsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/events",
    config: {
      access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin", "developer"] },
    },
    schema: {
      operationId: "eventsList",
      tags: ["events"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: EventListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/events/:eventId",
    config: {
      access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin", "developer"] },
    },
    schema: {
      operationId: "eventsGet",
      tags: ["events"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: EventParamsSchema,
      response: { ...authenticatedErrorResponses, 200: EventResponseSchema },
    },
  },
} satisfies ContractGroup;
