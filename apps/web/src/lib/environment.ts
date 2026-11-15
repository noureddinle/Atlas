import { ApiConfigurationError } from "../api/errors";

export interface PublicEnvironment {
  readonly NEXT_PUBLIC_API_BASE_URL?: string | undefined;
  readonly NODE_ENV?: string | undefined;
}

export const DEVELOPMENT_API_BASE_URL = "http://localhost:3000";

/** Production defaults to the browser origin whose /v1 routes belong to Fastify. */
export function apiBaseUrlFromEnv(env: PublicEnvironment, browserOrigin?: string): string {
  const configured = env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured;
  if (env.NODE_ENV !== "production") return DEVELOPMENT_API_BASE_URL;
  if (browserOrigin) return browserOrigin;
  throw new ApiConfigurationError("An API origin is required outside the browser.");
}
