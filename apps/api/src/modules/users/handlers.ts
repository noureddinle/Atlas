import {
  type AuthenticatedMutationHeaders,
  IDEMPOTENCY_KEY_HEADER,
  type UpdateUserProfileBody,
  type UserResponse,
} from "@software/contract";
import type { FastifyRequest } from "fastify";
import { requireSessionPrincipal } from "../../middleware/index.js";
import type { UsersService } from "./service.js";

export function createUsersHandlers(service: UsersService) {
  async function current(request: FastifyRequest): Promise<UserResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.current(identity.user.id);
  }

  async function updateProfile(
    request: FastifyRequest<{
      Body: UpdateUserProfileBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<UserResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.updateProfile(
      identity.user.id,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { current, updateProfile };
}

export type UsersHandlers = ReturnType<typeof createUsersHandlers>;
