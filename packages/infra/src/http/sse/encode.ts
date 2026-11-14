import {
  assertArgument,
  assertNonNegativeInteger,
  assertPositiveInteger,
  InfraError,
} from "../../shared/errors.js";
import type { SseMessage } from "./types.js";

const DEFAULT_MAX_FRAME_BYTES = 256 * 1024;

function assertSingleLine(value: string, field: "event" | "id"): void {
  assertArgument(
    typeof value === "string" && !/[\r\n]/.test(value) && !value.includes("\0"),
    `SSE ${field} must be a single line without NUL`,
  );
}

export function encodeSseMessage(
  message: SseMessage,
  maxFrameBytes = DEFAULT_MAX_FRAME_BYTES,
): Buffer {
  assertPositiveInteger(maxFrameBytes, "maxFrameBytes");

  const lines: string[] = [];

  if (message.event !== undefined) {
    assertSingleLine(message.event, "event");
    lines.push(`event: ${message.event}`);
  }

  if (message.id !== undefined) {
    assertSingleLine(message.id, "id");
    lines.push(`id: ${message.id}`);
  }

  if (message.retryMs !== undefined) {
    assertNonNegativeInteger(message.retryMs, "retryMs");
    lines.push(`retry: ${message.retryMs}`);
  }

  let data: string | undefined;

  try {
    data = JSON.stringify(message.data);
  } catch {
    throw new InfraError("codec_error", "SSE data must be JSON-serializable");
  }

  if (data === undefined) {
    throw new InfraError("codec_error", "SSE data must be JSON-serializable");
  }

  for (const line of data.split(/\r\n|\r|\n/)) {
    lines.push(`data: ${line}`);
  }

  const frame = `${lines.join("\n")}\n\n`;

  if (Buffer.byteLength(frame, "utf8") > maxFrameBytes) {
    throw new InfraError("codec_error", "SSE frame exceeds the configured size limit");
  }

  return Buffer.from(frame, "utf8");
}
