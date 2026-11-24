import { AtlasApiError, AtlasTransportError } from "./errors.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readErrorEnvelope(value: unknown): { code: string; message: string } | undefined {
  if (!isRecord(value) || !isRecord(value.error)) return undefined;
  const { code, message } = value.error;
  if (typeof code !== "string" || typeof message !== "string") return undefined;
  return { code, message };
}

function parseRetryAfterMs(header: string | null): number | undefined {
  const value = header?.trim();
  if (!value) return undefined;

  let delay: number;
  if (/^\d+$/.test(value)) {
    delay = Number(value) * 1000;
  } else {
    if (!/^[A-Za-z]/.test(value)) return undefined;
    delay = Date.parse(value) - Date.now();
  }
  return Number.isSafeInteger(delay) ? Math.max(0, delay) : undefined;
}

export async function readJsonResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    if (response.ok) {
      throw new AtlasTransportError("invalid_response", "Atlas returned invalid JSON.");
    }
  }

  if (!response.ok) {
    const error = readErrorEnvelope(data);
    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    throw new AtlasApiError({
      statusCode: response.status,
      code: error?.code ?? "http_error",
      message: error?.message ?? `Atlas request failed (HTTP ${response.status}).`,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    });
  }

  const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json" && !mediaType?.endsWith("+json")) {
    throw new AtlasTransportError("invalid_response", "Atlas returned an unexpected content type.");
  }

  return data as T;
}
