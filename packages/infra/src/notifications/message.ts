import { ResourceChangeNotificationSchema } from "@software/contract";
import type { ResourceChangeTarget } from "./types.js";

export function parseResourceChange(payload: string | undefined): ResourceChangeTarget | undefined {
  if (!payload || Buffer.byteLength(payload, "utf8") > 1_024) return;
  try {
    const parsed = ResourceChangeNotificationSchema.safeParse(JSON.parse(payload));
    if (!parsed.success) return;
    const { version: _version, ...target } = parsed.data;
    return target;
  } catch {
    return;
  }
}
