import type { Config } from "@software/config";
import {
  PostgresResourceChangeListener,
  type PostgresResourceChangeListenerOptions,
} from "@software/infra";

export function createApiResourceChangeListener(
  config: Pick<Config, "DATABASE_URL">,
  options: Omit<
    PostgresResourceChangeListenerOptions,
    "connectionString"
  >,
): PostgresResourceChangeListener {
  return new PostgresResourceChangeListener({
    ...options,
    connectionString: config.DATABASE_URL,
  });
}