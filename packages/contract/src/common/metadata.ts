import { z } from "zod";

const encoder = new TextEncoder();

/** Technical JSON only. A supplied object replaces the stored metadata object. */
export function technicalMetadataSchema(maxBytes = 16 * 1024) {
  return z
    .record(z.string(), z.json())
    .refine(
      (value) => encoder.encode(JSON.stringify(value)).byteLength <= maxBytes,
      `Metadata must serialize to at most ${maxBytes} UTF-8 bytes`,
    );
}
