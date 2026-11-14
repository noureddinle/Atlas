import type { Config } from "@software/config";
import {
  type Logger,
  noopLogger,
  ResourceChangeHub,
  type ResourceChangeSource,
} from "@software/infra";
import { createApiResourceChangeListener } from "../clients/index.js";

export interface ManagedResourceChanges {
  readonly source: ResourceChangeSource;
  start(): void;
  close(): Promise<void>;
}

export function createConfiguredResourceChanges(
  config: Pick<Config, "DATABASE_URL">,
  logger: Logger = noopLogger,
): ManagedResourceChanges {
  const hub = new ResourceChangeHub();
  const listener = createApiResourceChangeListener(config, {
    hub,
    logger,
  });

  let closing: Promise<void> | undefined;

  return {
    source: hub,

    start() {
      listener.start();
    },

    close() {
      closing ??= (async () => {
        try {
          hub.close();
        } finally {
          await listener.close();
        }
      })();

      return closing;
    },
  };
}