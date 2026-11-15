import type {
  AcknowledgedResponse,
  AuthenticationResponse,
  BrowserSessionResponse,
  ChangePasswordBody,
  CurrentSessionResponse,
  LoginBody,
  RegisterBody,
  RequestPasswordResetBody,
  ResetPasswordBody,
  VerifyEmailBody,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { SessionCookies } from "../../http/index.js";
import { requireSessionPrincipal } from "../../middleware/index.js";
import { toUserDto } from "../users/index.js";
import { toSessionDto } from "./mappers.js";
import type { AuthService } from "./service.js";

export function createAuthHandlers(service: AuthService, sessionCookies?: SessionCookies) {
  function cookies(): SessionCookies {
    if (!sessionCookies)
      throw new AppError("service_unavailable", "Browser sessions are unavailable.");
    return sessionCookies;
  }
  async function browserLogin(
    request: FastifyRequest<{ Body: LoginBody }>,
    reply: FastifyReply,
  ): Promise<BrowserSessionResponse> {
    const browser = cookies();
    browser.requireOrigin(request.headers);
    const replaceToken = browser.read(request.headers);
    const result = await service.login(request.body, replaceToken ? { replaceToken } : {});
    browser.write(reply, result.token, result.session.expires_at);
    return {
      user: toUserDto(result.user),
      session: toSessionDto(result.session),
      csrfToken: browser.csrfToken(result.session.id),
    };
  }
  async function browserSession(request: FastifyRequest): Promise<BrowserSessionResponse> {
    const identity = requireSessionPrincipal(request.auth);
    if (identity.transport !== "cookie")
      throw new AppError("unauthorized", "Authentication failed.");
    return {
      user: toUserDto(identity.user),
      session: toSessionDto(identity.session),
      csrfToken: cookies().csrfToken(identity.session.id),
    };
  }
  async function login(
    request: FastifyRequest<{ Body: LoginBody }>,
  ): Promise<AuthenticationResponse> {
    const result = await service.login(request.body);

    return {
      user: toUserDto(result.user),
      session: toSessionDto(result.session),
      token: result.token,
      tokenType: "Bearer",
    };
  }

  async function current(request: FastifyRequest): Promise<CurrentSessionResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return {
      user: toUserDto(identity.user),
      session: toSessionDto(identity.session),
    };
  }

  async function logout(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = requireSessionPrincipal(request.auth);

    await service.logout(identity);
    if (identity.transport === "cookie") cookies().clear(reply);

    reply.code(202);
    return { accepted: true };
  }

  async function logoutAll(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = requireSessionPrincipal(request.auth);

    await service.logoutAll(identity);
    if (identity.transport === "cookie") cookies().clear(reply);

    reply.code(202);
    return { accepted: true };
  }

  async function register(
    request: FastifyRequest<{ Body: RegisterBody }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    await service.register(request.body);
    reply.code(202);
    return { accepted: true };
  }
  async function requestPasswordReset(
    request: FastifyRequest<{ Body: RequestPasswordResetBody }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    await service.requestPasswordReset(request.body);
    reply.code(202);
    return { accepted: true };
  }
  async function resetPassword(
    request: FastifyRequest<{ Body: ResetPasswordBody }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    await service.resetPassword(request.body);
    reply.code(202);
    return { accepted: true };
  }
  async function changePassword(
    request: FastifyRequest<{ Body: ChangePasswordBody }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = requireSessionPrincipal(request.auth);
    await service.changePassword(identity, request.body);
    if (identity.transport === "cookie") cookies().clear(reply);
    reply.code(202);
    return { accepted: true };
  }
  async function requestEmailVerification(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    const identity = requireSessionPrincipal(request.auth);
    await service.requestEmailVerification(identity);
    reply.code(202);
    return { accepted: true };
  }
  async function verifyEmail(
    request: FastifyRequest<{ Body: VerifyEmailBody }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    await service.verifyEmail(request.body);
    reply.code(202);
    return { accepted: true };
  }
  return {
    browserLogin,
    browserSession,
    login,
    current,
    logout,
    logoutAll,
    register,
    requestPasswordReset,
    resetPassword,
    changePassword,
    requestEmailVerification,
    verifyEmail,
  };
}

export type AuthHandlers = ReturnType<typeof createAuthHandlers>;
