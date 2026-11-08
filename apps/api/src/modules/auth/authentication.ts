import { AuthorizationHeadersSchema } from "@software/contract";
import { AppError } from "@software/shared";
import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";
import type {
  AuthenticatedSession,
  AuthService,
} from "./service.js";

export type SessionAuthenticator =
  Pick<AuthService, "authenticate">;

export async function authenticateSession(
  auth: SessionAuthenticator,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthenticatedSession> {
  reply.header("Cache-Control", "no-store");

  try {
    const parsed = AuthorizationHeadersSchema.safeParse(
      request.headers,
    );

    if (!parsed.success) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    return await auth.authenticate(
      parsed.data.authorization.slice(7),
    );
  } catch (error) {
    if (
      error instanceof AppError &&
      error.code === "unauthorized"
    ) {
      reply.header("WWW-Authenticate", "Bearer");
    }

    throw error;
  }
}