import { once } from "node:events";
import type { ServerResponse } from "node:http";
import { assertArgument, assertPositiveInteger, InfraError } from "../../shared/errors.js";

function assertWritable(response: ServerResponse): void {
  if (response.destroyed || response.writableEnded || !response.writable) {
    throw new InfraError("invalid_state", "SSE connection is closed");
  }
}

export async function writeSseFrame(
  response: ServerResponse,
  frame: Buffer,
  signal: AbortSignal,
  writeTimeoutMs: number,
): Promise<void> {
  assertPositiveInteger(writeTimeoutMs, "writeTimeoutMs");
  assertArgument(writeTimeoutMs <= 2_147_483_647, "writeTimeoutMs exceeds the timer limit");
  signal.throwIfAborted();

  const disconnected = new AbortController();
  const deadline = AbortSignal.timeout(writeTimeoutMs);
  const waitSignal = AbortSignal.any([signal, disconnected.signal, deadline]);
  const onClose = () => disconnected.abort();

  response.once("close", onClose);

  try {
    assertWritable(response);

    if (response.writableNeedDrain) {
      await once(response, "drain", { signal: waitSignal });
    }

    waitSignal.throwIfAborted();
    assertWritable(response);

    if (!response.write(frame)) {
      await once(response, "drain", { signal: waitSignal });
    }
  } catch (error) {
    signal.throwIfAborted();

    if (disconnected.signal.aborted) {
      throw new InfraError("invalid_state", "SSE connection is closed");
    }

    if (deadline.aborted) {
      throw new InfraError("timeout", "SSE client did not drain within the write deadline");
    }

    if (error instanceof InfraError) throw error;

    throw new InfraError("backend_unavailable", "SSE connection write failed");
  } finally {
    response.off("close", onClose);
  }
}
