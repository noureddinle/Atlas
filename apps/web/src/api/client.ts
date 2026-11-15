import {
  ApiErrorResponseSchema,
  CSRF_TOKEN_HEADER,
  type HttpContract,
  IDEMPOTENCY_KEY_HEADER,
  SESSION_ID_HEADER,
} from "@software/contract";
import { z } from "zod";
import {
  ApiConfigurationError,
  ApiError,
  NetworkError,
  parseRetryAfter,
  RequestAbortedError,
  ResponseValidationError,
} from "./errors.js";

/**
 * Transport credentials for one request. Methods keep bearer secrets and browser
 * CSRF proofs out of the enumerable object surface.
 */
export interface AuthCredential {
  authorization(): string | undefined;
  /** Browser sessions expose only their ID and CSRF proof; the credential stays HttpOnly. */
  cookieSession?(): { readonly sessionId: string; readonly csrfToken: string } | null;
  /** Aborted when the session that owns the credential ends. */
  readonly signal?: AbortSignal;
  /** Invoked when the API rejects this credential with 401. */
  reportUnauthorized?(): void;
}

export interface RequestOptions {
  readonly signal?: AbortSignal;
}

type RouteSchema<C extends HttpContract> = C["schema"];
type RouteResponses<C extends HttpContract> = RouteSchema<C>["response"];
type SuccessStatus = 200 | 201 | 202 | 204;
type SuccessSchema<C extends HttpContract> = RouteResponses<C>[Extract<
  keyof RouteResponses<C>,
  SuccessStatus
>];

export type RouteParams<C extends HttpContract> =
  RouteSchema<C> extends {
    params: infer P extends z.ZodType;
  }
    ? z.input<P>
    : never;
export type RouteQuery<C extends HttpContract> =
  RouteSchema<C> extends {
    querystring: infer Q extends z.ZodType;
  }
    ? z.input<Q>
    : never;
export type RouteBody<C extends HttpContract> =
  RouteSchema<C> extends {
    body: infer B extends z.ZodType;
  }
    ? z.input<B>
    : never;
export type RouteResponse<C extends HttpContract> =
  SuccessSchema<C> extends z.ZodType ? z.output<SuccessSchema<C>> : never;

type ParamsInput<C extends HttpContract> = [RouteParams<C>] extends [never]
  ? { readonly params?: undefined }
  : { readonly params: RouteParams<C> };
type QueryInput<C extends HttpContract> = [RouteQuery<C>] extends [never]
  ? { readonly query?: undefined }
  : Partial<RouteQuery<C>> extends RouteQuery<C>
    ? { readonly query?: RouteQuery<C> }
    : { readonly query: RouteQuery<C> };
type BodyInput<C extends HttpContract> = [RouteBody<C>] extends [never]
  ? { readonly body?: undefined }
  : { readonly body: RouteBody<C> };
type AuthInput<C extends HttpContract> = C["config"]["access"]["kind"] extends
  | "session"
  | "merchant"
  ? { readonly auth: AuthCredential }
  : { readonly auth?: undefined };
type HeaderShape<C extends HttpContract> =
  RouteSchema<C> extends { headers: { shape: infer S } } ? S : Record<never, never>;
type IdempotencyInput<C extends HttpContract> =
  HeaderShape<C> extends { [IDEMPOTENCY_KEY_HEADER]: infer K }
    ? K extends z.ZodOptional
      ? { readonly idempotencyKey?: string }
      : { readonly idempotencyKey: string }
    : { readonly idempotencyKey?: undefined };

/** Request input derived from the contract: params, query, body, auth and idempotency. */
export type RouteInput<C extends HttpContract> = ParamsInput<C> &
  QueryInput<C> &
  BodyInput<C> &
  AuthInput<C> &
  IdempotencyInput<C> &
  RequestOptions & {
    /**
     * Set to false when a 401 can mean a failed password proof rather than a
     * rejected session, so the session layer is not told the credential expired.
     */
    readonly expireOnUnauthorized?: boolean;
  };

export interface ApiClient {
  request<C extends HttpContract>(route: C, input: RouteInput<C>): Promise<RouteResponse<C>>;
}

export interface ApiClientOptions {
  /** Absolute API origin with an optional path prefix. Validated on first use. */
  readonly baseUrl: string | (() => string);
  /** Require HTTPS except for loopback hosts. Enable for production builds. */
  readonly requireHttps?: boolean;
  readonly fetch?: (input: string, init: RequestInit) => Promise<Response>;
}

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Validates the public API base URL. Credentials, query strings and fragments are rejected. */
export function parseApiBaseUrl(raw: string, options: { requireHttps?: boolean } = {}): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApiConfigurationError("The API base URL must be an absolute URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiConfigurationError("The API base URL must use HTTP or HTTPS.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ApiConfigurationError(
      "The API base URL must not contain credentials, a query or a fragment.",
    );
  }
  if (options.requireHttps && url.protocol !== "https:" && !loopbackHosts.has(url.hostname)) {
    throw new ApiConfigurationError("The API base URL must use HTTPS.");
  }
  // A bare origin keeps the pathname "/"; buildUrl strips trailing slashes when joining.
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url;
}

function entriesOf(value: unknown): [string, unknown][] {
  return typeof value === "object" && value !== null ? Object.entries(value) : [];
}

function buildUrl(base: URL, template: string, params: unknown, query: unknown) {
  const values = new Map(entriesOf(params));
  const path = template.replace(/:([A-Za-z][A-Za-z0-9]*)/g, (_match, name: string) => {
    const value = values.get(name);
    if (typeof value !== "string" || value.length === 0) {
      throw new TypeError(`Missing path parameter "${name}" for ${template}`);
    }
    return encodeURIComponent(value);
  });
  const url = new URL(base.href);
  url.pathname = `${base.pathname.replace(/\/+$/, "")}${path}`;
  for (const [name, value] of entriesOf(query)) {
    if (value === undefined) continue;
    // Contract query values, including limits and booleans, are strings on the wire.
    if (typeof value !== "string")
      throw new TypeError(`Query parameter "${name}" must be a string`);
    url.searchParams.append(name, value);
  }
  return url.href;
}

function requiresIdempotencyKey(route: HttpContract): boolean {
  const headers = route.schema.headers;
  if (!(headers instanceof z.ZodObject)) return false;
  const field: z.ZodType | undefined = headers.shape[IDEMPOTENCY_KEY_HEADER];
  return field !== undefined && !field.safeParse(undefined).success;
}

function combineSignals(signals: (AbortSignal | undefined)[]): AbortSignal | undefined {
  const present = signals.filter((signal) => signal !== undefined);
  if (present.length <= 1) return present[0];
  if (typeof AbortSignal.any === "function") return AbortSignal.any(present);
  const controller = new AbortController();
  for (const signal of present) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), {
      once: true,
      signal: controller.signal,
    });
  }
  return controller.signal;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  if (text.length === 0) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function issuesOf(error: z.ZodError) {
  return error.issues.map((issue) => ({ path: issue.path, code: issue.code }));
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const send = options.fetch ?? ((input: string, init: RequestInit) => fetch(input, init));
  let base: URL | undefined;
  const resolveBase = () => {
    base ??= parseApiBaseUrl(
      typeof options.baseUrl === "function" ? options.baseUrl() : options.baseUrl,
      options.requireHttps === undefined ? {} : { requireHttps: options.requireHttps },
    );
    return base;
  };

  async function execute<C extends HttpContract>(
    route: C,
    input: RouteInput<C>,
  ): Promise<RouteResponse<C>> {
    const operationId = route.schema.operationId;
    const sessionSignal = input.auth?.signal;
    const signal = combineSignals([input.signal, sessionSignal]);
    const aborted = () =>
      new RequestAbortedError(operationId, sessionSignal?.aborted ? "session_ended" : "cancelled");

    const url = buildUrl(resolveBase(), route.url, input.params, input.query);
    const headers = new Headers({ accept: "application/json" });
    const authorization = input.auth?.authorization();
    const cookieSession = input.auth?.cookieSession;
    const browserLogin = operationId === "authBrowserLogin";
    const usesCookies = cookieSession !== undefined || browserLogin;
    if (authorization && usesCookies) throw new TypeError("Ambiguous authentication transport");
    if (authorization) headers.set("authorization", authorization);
    if (cookieSession) {
      const session = cookieSession();
      if (!session && operationId !== "authBrowserSession")
        throw new TypeError("Missing browser session binding");
      if (session) {
        headers.set(SESSION_ID_HEADER, session.sessionId);
        if (!["GET", "HEAD", "OPTIONS"].includes(route.method))
          headers.set(CSRF_TOKEN_HEADER, session.csrfToken);
      }
    } else if (input.auth && !authorization)
      throw new TypeError("Missing authentication credential");
    if (input.idempotencyKey !== undefined) {
      headers.set(IDEMPOTENCY_KEY_HEADER, input.idempotencyKey);
    } else if (requiresIdempotencyKey(route)) {
      throw new TypeError(`${operationId} requires an idempotency key`);
    }
    const init: RequestInit = {
      method: route.method,
      headers,
      // Public capability and bearer requests stay independent of ambient browser cookies.
      credentials: usesCookies ? "include" : "omit",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    };
    if (route.schema.body !== undefined) {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(input.body ?? {});
    }
    if (signal) {
      if (signal.aborted) throw aborted();
      init.signal = signal;
    }

    let response: Response;
    let text: string;
    try {
      response = await send(url, init);
      text = await response.text();
    } catch (cause) {
      if (signal?.aborted) throw aborted();
      throw new NetworkError(operationId, { cause });
    }
    // A response that arrives after its session ended must not reach the cache.
    if (signal?.aborted) throw aborted();

    const body = parseJson(text);
    const status = response.status;

    if (status >= 200 && status < 300) {
      const schema: z.ZodType | undefined = route.schema.response[status];
      if (schema === undefined) {
        throw new ResponseValidationError({ status, operationId, reason: "unexpected_status" });
      }
      if (!body.ok) {
        throw new ResponseValidationError({ status, operationId, reason: "invalid_json" });
      }
      const parsed = schema.safeParse(body.value);
      if (!parsed.success) {
        throw new ResponseValidationError({
          status,
          operationId,
          reason: "schema_mismatch",
          issues: issuesOf(parsed.error),
        });
      }
      // The runtime schema is the route's declared success schema for this status.
      return parsed.data as RouteResponse<C>;
    }

    const envelope = body.ok ? ApiErrorResponseSchema.safeParse(body.value) : undefined;
    if (!envelope?.success) {
      throw new ResponseValidationError({
        status,
        operationId,
        reason: body.ok ? "invalid_error_envelope" : "invalid_json",
      });
    }
    if (status === 401 && input.expireOnUnauthorized !== false) {
      input.auth?.reportUnauthorized?.();
    }
    throw new ApiError({
      status,
      code: envelope.data.error.code,
      message: envelope.data.error.message,
      operationId,
      retryAfterMs: parseRetryAfter(response.headers.get("retry-after")),
    });
  }

  // Serialize responses that set/clear the shared cookie. A delayed logout response
  // must not erase a subsequent login on this client.
  let transition: Promise<void> = Promise.resolve();
  const transitions = new Set([
    "authBrowserLogin",
    "authLogout",
    "authLogoutAll",
    "authChangePassword",
  ]);
  function request<C extends HttpContract>(
    route: C,
    input: RouteInput<C>,
  ): Promise<RouteResponse<C>> {
    if (
      !transitions.has(route.schema.operationId) ||
      (route.schema.operationId !== "authBrowserLogin" && !input.auth?.cookieSession)
    )
      return execute(route, input);
    const result = transition.then(() => execute(route, input));
    transition = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return { request };
}

/**
 * One key per logical submission (32 hex characters, within the contract's
 * printable-ASCII rule). Uses getRandomValues so it also works on insecure
 * development origins, where crypto.randomUUID is unavailable.
 */
export function createIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
