export class AtlasError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AtlasError";
  }
}

export interface AtlasApiErrorOptions {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly retryAfterMs?: number;
}

export class AtlasApiError extends AtlasError {
  readonly statusCode: number;
  readonly code: string;
  readonly retryAfterMs: number | undefined;

  constructor(options: AtlasApiErrorOptions) {
    super(options.message);
    this.name = "AtlasApiError";
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export type AtlasTransportErrorCode =
  | "network_error"
  | "timeout"
  | "aborted"
  | "invalid_response";

export class AtlasTransportError extends AtlasError {
  constructor(
    readonly code: AtlasTransportErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AtlasTransportError";
  }
}