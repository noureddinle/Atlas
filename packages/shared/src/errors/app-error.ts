import { type ErrorCode, errorStatusCodes } from "./codes.js";

/** Messages must be safe to return to clients; never include credentials or personal data. */
export class AppError extends Error {
  readonly statusCode: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = errorStatusCodes[code];
  }
}
