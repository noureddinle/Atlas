import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { AccessPolicy, ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  CreateTransferRequestBodySchema,
  ListTransfersQuerySchema,
  TransferParamsSchema,
} from "./requests.js";
import { TransferListResponseSchema, TransferResponseSchema } from "./responses.js";

// Internal transfers are session-only in this phase.
const readAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin", "developer", "viewer"],
} satisfies AccessPolicy;

const writeAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin"],
} satisfies AccessPolicy;

const security: Record<string, string[]>[] = [{ sessionBearer: [] }, { sessionCookie: [] }];

const mutationErrors = { ...authenticatedErrorResponses, ...conflictErrorResponses };

export const transfersContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/transfers",
    config: { access: writeAccess },
    schema: {
      operationId: "transfersCreate",
      tags: ["transfers"],
      summary: "Move money between Main and pot accounts",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateTransferRequestBodySchema,
      response: { ...mutationErrors, 201: TransferResponseSchema },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/transfers",
    config: { access: readAccess },
    schema: {
      operationId: "transfersList",
      tags: ["transfers"],
      summary: "List transfers",
      security,
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListTransfersQuerySchema,
      response: { ...authenticatedErrorResponses, 200: TransferListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/transfers/:transferId",
    config: { access: readAccess },
    schema: {
      operationId: "transfersGet",
      tags: ["transfers"],
      summary: "Get transfer",
      security,
      headers: AuthorizationHeadersSchema,
      params: TransferParamsSchema,
      response: { ...authenticatedErrorResponses, 200: TransferResponseSchema },
    },
  },
  cancel: {
    method: "POST",
    url: "/v1/merchants/:merchantId/transfers/:transferId/cancel",
    config: { access: writeAccess },
    schema: {
      operationId: "transfersCancel",
      tags: ["transfers"],
      summary: "Cancel a transfer that was not sent to the partner",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: TransferParamsSchema,
      body: EmptyBodySchema,
      response: { ...mutationErrors, 200: TransferResponseSchema },
    },
  },
} satisfies ContractGroup;
