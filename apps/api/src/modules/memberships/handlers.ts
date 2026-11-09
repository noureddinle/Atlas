import {
  type AddMemberBody,
  type AuthenticatedMutationHeaders,
  type ChangeMemberRoleBody,
  type DeletedResponse,
  IDEMPOTENCY_KEY_HEADER,
  type MembershipListResponse,
  type MembershipParams,
  type MembershipResponse,
  type MerchantParams,
  type PaginationQuery,
  type RemoveMemberBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSessionPrincipal } from "../../middleware/index.js";
import type { MembershipsService } from "./service.js";

export function createMembershipsHandlers(service: MembershipsService) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<MembershipListResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.list(identity.user.id, request.params.merchantId, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: MembershipParams }>,
  ): Promise<MembershipResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.get(identity.user.id, request.params.merchantId, request.params.userId);
  }

  async function add(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: AddMemberBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MembershipResponse> {
    const identity = requireSessionPrincipal(request.auth);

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
  ): Promise<MembershipResponse> {
    const identity = requireSessionPrincipal(request.auth);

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
  ): Promise<DeletedResponse> {
    const identity = requireSessionPrincipal(request.auth);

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

export type MembershipsHandlers = ReturnType<typeof createMembershipsHandlers>;
