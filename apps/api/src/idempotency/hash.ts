import { sha256 } from "@software/crypto";
import { AppError } from "@software/shared";
import type {
  IdempotencyPayload,
  IdempotencyRequest,
} from "./types.js";

function normalizeJson(
  value: IdempotencyPayload,
  depth = 0,
): IdempotencyPayload {
  if (depth > 64) {
    throw new AppError(
      "validation_error",
      "Request data exceeds the nesting limit.",
    );
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeJson(item, depth + 1));
  }

  if (
    typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  ) {
    const entries: [string, IdempotencyPayload][] = [];

    for (const key of Object.keys(value).sort()) {
      const item = value[key];

      if (item !== undefined) {
        entries.push([key, normalizeJson(item, depth + 1)]);
      }
    }

    return Object.fromEntries(entries);
  }

  throw new AppError(
    "validation_error",
    "Request data must contain JSON values.",
  );
}

export function createRequestHash(
  request: IdempotencyRequest,
): string {
  return sha256(
    JSON.stringify({
      method: request.method,
      path: request.path,
      query: normalizeJson(request.query ?? null),
      body: normalizeJson(request.body),
    }),
  );
}