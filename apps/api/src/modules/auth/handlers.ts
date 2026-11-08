import type {
  AcknowledgedResponse,
  AuthenticationResponse,
  CurrentSessionResponse,
  LoginBody,
} from "@software/contract";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import { toUserDto } from "../users/mappers.js";
import { authenticateSession } from "./authentication.js";
import { toSessionDto } from "./mappers.js";
import type { AuthService } from "./service.js";

export function createAuthHandlers(service: AuthService) {
  async function login(
    request: FastifyRequest<{ Body: LoginBody }>,
    reply: FastifyReply,
  ): Promise<AuthenticationResponse> {
    reply.header("Cache-Control", "no-store");

    const result = await service.login(request.body);

    return {
      user: toUserDto(result.user),
      session: toSessionDto(result.session),
      token: result.token,
      tokenType: "Bearer",
    };
  }

  async function current(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<CurrentSessionResponse> {
    const identity = await authenticateSession(
      service,
      request,
      reply,
    );

    return {
      user: toUserDto(identity.user),
      session: toSessionDto(identity.session),
    };
  }

  async function logout(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = await authenticateSession(
      service,
      request,
      reply,
    );

    await service.logout(identity);

    reply.code(202);
    return { accepted: true };
  }

  async function logoutAll(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = await authenticateSession(
      service,
      request,
      reply,
    );

    await service.logoutAll(identity);

    reply.code(202);
    return { accepted: true };
  }

  return { login, current, logout, logoutAll };
}

export type AuthHandlers =
  ReturnType<typeof createAuthHandlers>;