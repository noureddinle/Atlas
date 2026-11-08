import { createHash } from "node:crypto";

// Unauthenticated content must never reach durable storage. These fixed fields
// support correlation and size diagnostics without retaining the body or headers.
export function summarizeRejectedCallback(rawBody: string): string {
  return JSON.stringify({
    body_sha256: createHash("sha256").update(rawBody, "utf8").digest("hex"),
    body_bytes: Buffer.byteLength(rawBody, "utf8"),
  });
}
