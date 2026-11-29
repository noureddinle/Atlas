import {
  type AccessPolicy,
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantParamsSchema,
} from "../common/index.js";
import {
  ConfirmRecipientBodySchema,
  CreateRecipientBodySchema,
  ListRecipientsQuerySchema,
  RecipientParamsSchema,
} from "./requests.js";
import {
  RecipientConfirmationChallengeResponseSchema,
  RecipientListResponseSchema,
  RecipientResponseSchema,
} from "./responses.js";

const access = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin"],
} satisfies AccessPolicy;

const security: Record<string, string[]>[] = [{ sessionBearer: [] }, { sessionCookie: [] }];

const mutationErrors = {
  ...authenticatedErrorResponses,
  ...conflictErrorResponses,
};

export const recipientsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/recipients",
    config: { access },
    schema: {
      operationId: "recipientsCreate",
      tags: ["recipients"],
      summary: "Create a recipient pending confirmation",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateRecipientBodySchema,
      response: { ...mutationErrors, 201: RecipientResponseSchema },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/recipients",
    config: { access },
    schema: {
      operationId: "recipientsList",
      tags: ["recipients"],
      summary: "List recipients",
      security,
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListRecipientsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: RecipientListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/recipients/:recipientId",
    config: { access },
    schema: {
      operationId: "recipientsGet",
      tags: ["recipients"],
      summary: "Get recipient",
      security,
      headers: AuthorizationHeadersSchema,
      params: RecipientParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: RecipientResponseSchema,
      },
    },
  },

  // The token is returned once; stored idempotent responses are encrypted.
  startConfirmation: {
    method: "POST",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/confirmation-challenges",
    config: { access },
    schema: {
      operationId: "recipientsStartConfirmation",
      tags: ["recipients"],
      summary: "Create recipient confirmation challenge",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: RecipientParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...mutationErrors,
        201: RecipientConfirmationChallengeResponseSchema,
      },
    },
  },

  confirm: {
    method: "POST",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/confirm",
    config: { access },
    schema: {
      operationId: "recipientsConfirm",
      tags: ["recipients"],
      summary: "Confirm recipient with its single-use challenge",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: RecipientParamsSchema,
      body: ConfirmRecipientBodySchema,
      response: { ...mutationErrors, 200: RecipientResponseSchema },
    },
  },

  disable: {
    method: "POST",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/disable",
    config: { access },
    schema: {
      operationId: "recipientsDisable",
      tags: ["recipients"],
      summary: "Disable recipient",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: RecipientParamsSchema,
      body: EmptyBodySchema,
      response: { ...mutationErrors, 200: RecipientResponseSchema },
    },
  },
} satisfies ContractGroup;
