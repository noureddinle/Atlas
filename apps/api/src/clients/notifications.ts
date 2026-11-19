import type { Config } from "@atlas/config";
import {
  PostgresResourceChangeListener,
  type PostgresResourceChangeListenerOptions,
} from "@atlas/infra";

export function createApiResourceChangeListener(
  config: Pick<Config, "DATABASE_URL">,
  options: Omit<PostgresResourceChangeListenerOptions, "connectionString">,
): PostgresResourceChangeListener {
  return new PostgresResourceChangeListener({
    ...options,
    connectionString: config.DATABASE_URL,
  });
}
