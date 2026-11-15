export const RESOURCE_CHANGE_CHANNEL = "resource_changes_v1";

/** Redis Pub/Sub ignores database selection, so scope channels explicitly. */
export function resourceChangeRedisChannel(options: {
  keyPrefix?: string | undefined;
  db?: number | undefined;
}): string {
  return `${options.keyPrefix ?? ""}${RESOURCE_CHANGE_CHANNEL}:${options.db ?? 0}`;
}
