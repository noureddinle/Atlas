import type { ConnectionOptions } from "node:tls";
import { assertArgument } from "../shared/errors.js";

export interface RedisTlsOptions {
  /** PEM certificate bundle. Include overlapping instance CAs during rotation. */
  ca?: string;
  /** Expected certificate DNS name when connecting through a different host. */
  servername?: string;
}

export function createRedisTlsOptions(
  url: string,
  options?: RedisTlsOptions,
): ConnectionOptions | undefined {
  if (!url.startsWith("rediss://")) {
    assertArgument(options === undefined, "Redis TLS options require a rediss:// URL");
    return undefined;
  }

  if (options?.ca !== undefined) {
    assertArgument(options.ca.trim().length > 0, "Redis TLS CA bundle must not be empty");
  }
  if (options?.servername !== undefined) {
    assertArgument(options.servername.trim().length > 0, "Redis TLS server name must not be empty");
  }

  return {
    minVersion: "TLSv1.2",
    rejectUnauthorized: true,
    ...(options?.ca !== undefined ? { ca: options.ca } : {}),
    ...(options?.servername !== undefined ? { servername: options.servername } : {}),
  };
}
