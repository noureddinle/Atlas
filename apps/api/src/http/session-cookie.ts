import type { Config } from "@software/config";
import {
  CSRF_TOKEN_HEADER,
  CsrfTokenSchema,
  SESSION_ID_HEADER,
  SecretTokenSchema,
} from "@software/contract";
import { deriveKey, hmacSha256, safeEqual } from "@software/crypto";
import { AppError } from "@software/shared";
import type { FastifyReply } from "fastify";

type CookieConfig = Pick<
  Config,
  "NODE_ENV" | "AUTH_COOKIE_SAME_SITE" | "WEB_ORIGIN" | "API_KEY_PEPPER"
>;
type Headers = Record<string, unknown>;

export function createSessionCookiePolicy(
  config: Pick<Config, "NODE_ENV" | "AUTH_COOKIE_SAME_SITE">,
) {
  const secure = config.NODE_ENV === "production" || config.AUTH_COOKIE_SAME_SITE === "none";
  return {
    name: secure ? "__Host-software-session" : "software_session",
    options: { httpOnly: true, secure, sameSite: config.AUTH_COOKIE_SAME_SITE, path: "/" },
  } as const;
}

export function createSessionCookies(
  config: CookieConfig,
  parseCookie: (header: string) => Record<string, string>,
) {
  const policy = createSessionCookiePolicy(config);
  const csrfKey = deriveKey(Buffer.from(config.API_KEY_PEPPER, "hex"), "software:session-csrf:v1");

  function csrfToken(sessionId: string): string {
    return hmacSha256(csrfKey, `session:${sessionId.toLowerCase()}`, "base64url");
  }

  function requireOrigin(headers: Headers): void {
    if (headers.origin !== config.WEB_ORIGIN) {
      throw new AppError("forbidden", "Browser request origin is not allowed.");
    }
  }

  function read(headers: Headers): string | undefined {
    if (typeof headers.cookie !== "string") return undefined;
    const matching = headers.cookie
      .split(";")
      .filter((part) => part.slice(0, part.indexOf("=")).trim() === policy.name);
    if (matching.length > 1) throw new AppError("unauthorized", "Authentication failed.");
    const parsed = SecretTokenSchema.safeParse(parseCookie(headers.cookie)[policy.name]);
    return parsed.success ? parsed.data : undefined;
  }

  function verify(headers: Headers, sessionId: string, method: string): void {
    const expectedSession = headers[SESSION_ID_HEADER];
    if (
      expectedSession !== undefined &&
      (typeof expectedSession !== "string" ||
        expectedSession.toLowerCase() !== sessionId.toLowerCase())
    ) {
      throw new AppError("unauthorized", "Authentication failed.");
    }
    if (headers.origin !== undefined) requireOrigin(headers);
    if (["GET", "HEAD", "OPTIONS"].includes(method)) return;
    requireOrigin(headers);
    const proof = CsrfTokenSchema.safeParse(headers[CSRF_TOKEN_HEADER]);
    if (!proof.success || !safeEqual(proof.data, csrfToken(sessionId))) {
      throw new AppError("forbidden", "CSRF validation failed.");
    }
  }

  function write(reply: FastifyReply, token: string, expiresAt: Date): void {
    reply.setCookie(policy.name, SecretTokenSchema.parse(token), {
      ...policy.options,
      expires: expiresAt,
    });
  }

  function clear(reply: FastifyReply): void {
    reply.clearCookie(policy.name, policy.options);
  }

  return { ...policy, read, requireOrigin, verify, csrfToken, write, clear };
}

export type SessionCookies = ReturnType<typeof createSessionCookies>;
export type SessionCookiePolicy = ReturnType<typeof createSessionCookiePolicy>;
