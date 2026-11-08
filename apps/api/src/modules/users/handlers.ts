import {
  type AuthenticatedMutationHeaders,
  IDEMPOTENCY_KEY_HEADER,
  type UpdateUserProfileBody,
  type UserResponse,
} from "@software/contract";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import {
  authenticateSession,
  type SessionAuthenticator,
} from "../auth/authentication.js";
import type { UsersService } from "./service.js";

export function createUsersHandlers(
  service: UsersService,
  auth: SessionAuthenticator,
) {
  async function current(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<UserResponse> {
    const identity = await authenticateSession(
      auth,
      request,
      reply,
    );

    return service.current(identity.user.id);
  }

  async function updateProfile(
    request: FastifyRequest<{
      Body: UpdateUserProfileBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<UserResponse> {
    const identity = await authenticateSession(
      auth,
      request,
      reply,
    );

    return service.updateProfile(
      identity.user.id,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { current, updateProfile };
}

export type UsersHandlers =
  ReturnType<typeof createUsersHandlers>;