import { request } from "node:https";
import { assertArgument, InfraError } from "../shared/errors.js";
import { resolvePublicHttpsDestination } from "./destination.js";
import type {
  PublicHttpsResponse,
  PublicHttpsSender,
  PublicHttpsSenderOptions,
} from "./types.js";

const MAX_BODY_BYTES = 1_048_576;

const MANAGED_HEADERS = new Set([
  "connection",
  "content-length",
  "expect",
  "host",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export function createPublicHttpsSender(
  options: PublicHttpsSenderOptions = {},
): PublicHttpsSender {
  const timeoutMs = options.timeoutMs ?? 10_000;

  assertArgument(
    Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30_000,
    "HTTPS timeout must be between 1 and 30000 milliseconds",
  );

  return {
    async postJson(input) {
      input.signal?.throwIfAborted();

      assertArgument(
        input.body instanceof Uint8Array &&
          input.body.byteLength > 0 &&
          input.body.byteLength <= MAX_BODY_BYTES,
        "JSON request body must be between 1 byte and 1 MiB",
      );

      const body = Buffer.from(input.body);
      const headers: Record<string, string> = {};

      for (const [name, value] of Object.entries(input.headers ?? {})) {
        const normalized = name.toLowerCase();

        assertArgument(
          !MANAGED_HEADERS.has(normalized),
          "Managed HTTP headers cannot be overridden",
        );

        headers[normalized] = value;
      }

      const startedAt = performance.now();

      const destination = await resolvePublicHttpsDestination(
        input.url,
        options.lookupHost,
      );

      input.signal?.throwIfAborted();

      const deadline = AbortSignal.timeout(timeoutMs);
      const signal = input.signal
        ? AbortSignal.any([input.signal, deadline])
        : deadline;

      try {
        return await new Promise<PublicHttpsResponse>((resolve, reject) => {
          const req = request(
            destination.url,
            {
              method: "POST",
              agent: false,
              family: destination.family,
              rejectUnauthorized: true,
              maxHeaderSize: 16_384,
              signal,

              lookup(_hostname, lookupOptions, callback) {
                const { address, family } = destination;

                if (lookupOptions.all) {
                  callback(null, [{ address, family }]);
                } else {
                  callback(null, address, family);
                }
              },

              headers: {
                ...headers,
                host: destination.url.host,
                "content-type": "application/json",
                "content-length": body.byteLength,
                connection: "close",
              },
            },

            (response) => {
              const statusCode = response.statusCode;
              const retryAfter = response.headers["retry-after"];

              response.on("error", reject);

              // Delivery needs response headers; discard the response body.
              response.destroy();

              if (
                statusCode === undefined ||
                statusCode < 100 ||
                statusCode > 599
              ) {
                reject(
                  new InfraError(
                    "backend_unavailable",
                    "Invalid HTTPS response status",
                  ),
                );
                return;
              }

              resolve({
                statusCode,
                durationMs: Math.round(performance.now() - startedAt),
                ...(typeof retryAfter === "string" && retryAfter.length <= 128
                  ? { retryAfter }
                  : {}),
              });
            },
          );

          req.once("upgrade", (_response, socket) => {
            socket.destroy();

            reject(
              new InfraError(
                "backend_unavailable",
                "HTTPS protocol upgrades are unsupported",
              ),
            );
          });

          req.on("error", reject);
          req.end(body);
        });
      } catch (error) {
        input.signal?.throwIfAborted();

        if (deadline.aborted) {
          throw new InfraError("timeout", "HTTPS request timed out");
        }

        if (error instanceof InfraError) throw error;

        throw new InfraError(
          "backend_unavailable",
          "HTTPS request failed",
        );
      }
    },
  };
}