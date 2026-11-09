import { InfraError, PermanentJobError } from "./errors.js";

/**
 * The logging contract this package writes to. It is the shape of a pino logger
 * (and therefore of Fastify's `request.log` / `app.log`), so callers pass their
 * existing logger instead of adopting a new one.
 *
 * Rule for everything in this package: log identifiers and counts, never
 * payloads. Job data, cache values and rate-limit keys can carry personal data.
 */
export interface Logger {
  debug(obj: Record<string, unknown>, msg: string): void;
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
  child?(bindings: Record<string, unknown>): Logger;
}

const noop = (): void => {};

export const noopLogger: Logger = {
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
};

export function childLogger(logger: Logger, bindings: Record<string, unknown>): Logger {
  if (typeof logger.child === "function") {
    return logger.child(bindings);
  }
  return {
    debug: (obj, msg) => logger.debug({ ...bindings, ...obj }, msg),
    info: (obj, msg) => logger.info({ ...bindings, ...obj }, msg),
    warn: (obj, msg) => logger.warn({ ...bindings, ...obj }, msg),
    error: (obj, msg) => logger.error({ ...bindings, ...obj }, msg),
  };
}

export interface ErrorDiagnostic {
  readonly name: string;
  readonly code?: string;
}

// Keep only approved technical codes. An arbitrary `code` can contain user data too.
const diagnosticCodes = new Set([
  "invalid_argument",
  "invalid_state",
  "unknown_job",
  "job_payload_invalid",
  "shutdown_in_progress",
  "timeout",
  "codec_error",
  "backend_unavailable",
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOENT",
  "EACCES",
  "EPERM",
  "08001",
  "08006",
  "22P02",
  "23502",
  "23503",
  "23505",
  "23514",
  "25P02",
  "28P01",
  "3D000",
  "40001",
  "40P01",
  "42501",
  "42601",
  "42703",
  "42883",
  "42P01",
  "53300",
  "55000",
  "55P03",
  "57014",
  "57P01",
  "57P03",
  "P0001",
  "XX000",
]);

/** Shared by logs, health reports and persisted job failures. Never includes raw error text. */
export function errorDiagnostic(error: unknown): ErrorDiagnostic {
  if (!(error instanceof Error)) return { name: "UnknownError" };

  let name = "Error";
  if (error instanceof InfraError) name = "InfraError";
  else if (error instanceof PermanentJobError) name = "PermanentJobError";
  else if (error instanceof TypeError) name = "TypeError";
  else if (error instanceof RangeError) name = "RangeError";
  else if (error instanceof SyntaxError) name = "SyntaxError";
  else if (error instanceof AggregateError) name = "AggregateError";
  // Inspect a data property rather than invoking an arbitrary error-code getter.
  const code: unknown = Object.getOwnPropertyDescriptor(error, "code")?.value;
  return { name, ...(typeof code === "string" && diagnosticCodes.has(code) ? { code } : {}) };
}

export function errorFields(error: unknown): { err: ErrorDiagnostic } {
  return { err: errorDiagnostic(error) };
}
