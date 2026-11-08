import {
  type AddMemberBody,
  type AuthenticatedMutationHeaders,
  type ChangeMemberRoleBody,
  type DeletedResponse,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantParams,
  type MembershipListResponse,
  type MembershipParams,
  type MembershipResponse,
  type PaginationQuery,
  type RemoveMemberBody,
} from "@software/contract";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import {
  authenticateSession,
  type SessionAuthenticator,
} from "../auth/authentication.js";
import type { MembershipsService } from "./service.js";

export function createMembershipsHandlers(
  service: MembershipsService,
  auth: SessionAuthenticator,
) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: PaginationQuery;
    }>,
    reply: FastifyReply,
  ): Promise<MembershipListResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.list(
      identity.user.id,
      request.params.merchantId,
      request.query,
    );
  }

  async function get(
    request: FastifyRequest<{ Params: MembershipParams }>,
    reply: FastifyReply,
  ): Promise<MembershipResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.get(
      identity.user.id,
      request.params.merchantId,
      request.params.userId,
    );
  }

  async function add(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: AddMemberBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MembershipResponse> {
    const identity = await authenticateSession(auth, request, reply);

    const response = await service.add(
      identity.user.id,
      request.params.merchantId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function changeRole(
    request: FastifyRequest<{
      Params: MembershipParams;
      Body: ChangeMemberRoleBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MembershipResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.changeRole(
      identity.user.id,
      request.params.merchantId,
      request.params.userId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function remove(
    request: FastifyRequest<{
      Params: MembershipParams;
      Body: RemoveMemberBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<DeletedResponse> {
    const identity = await authenticateSession(auth, request, reply);

    return service.remove(
      identity.user.id,
      request.params.merchantId,
      request.params.userId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { list, get, add, changeRole, remove };
}

export type MembershipsHandlers =
  ReturnType<typeof createMembershipsHandlers>;