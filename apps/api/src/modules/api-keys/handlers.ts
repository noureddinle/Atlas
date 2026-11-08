import {
  type ApiKeyListResponse,
  type ApiKeyParams,
  type ApiKeyResponse,
  type AuthenticatedMutationHeaders,
  type CreateApiKeyBody,
  type CreateApiKeyResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantModeParams,
  type PaginationQuery,
  type RenameApiKeyBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  authenticateSession,
  type SessionAuthenticator,
} from "../auth/authentication.js";
import type { ApiKeysService } from "./service.js";

export function createApiKeysHandlers(
  service: ApiKeysService,
  auth: SessionAuthenticator,
) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateApiKeyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CreateApiKeyResponse> {
    const identity = await authenticateSession(auth, request, reply);
    const response = await service.create(
      identity.user.id,
      request.params,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: PaginationQuery;
    }>,
    reply: FastifyReply,
  ): Promise<ApiKeyListResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.list(
      identity.user.id,
      request.params,
      request.query,
    );
  }

  async function get(
    request: FastifyRequest<{ Params: ApiKeyParams }>,
    reply: FastifyReply,
  ): Promise<ApiKeyResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.get(identity.user.id, request.params);
  }

  async function rename(
    request: FastifyRequest<{
      Params: ApiKeyParams;
      Body: RenameApiKeyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<ApiKeyResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.rename(
      identity.user.id,
      request.params,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function revoke(
    request: FastifyRequest<{
      Params: ApiKeyParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<ApiKeyResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.revoke(
      identity.user.id,
      request.params,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function rotate(
    request: FastifyRequest<{
      Params: ApiKeyParams;
      Body: CreateApiKeyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CreateApiKeyResponse> {
    const identity = await authenticateSession(auth, request, reply);
    const response = await service.rotate(
      identity.user.id,
      request.params,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  return { create, list, get, rename, revoke, rotate };
}

export type ApiKeysHandlers = ReturnType<typeof createApiKeysHandlers>;