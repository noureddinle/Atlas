import { assertJsonObject } from "../shared/validation.js";
import type { MonitoringAlertStatus, RaiseMonitoringAlertInput } from "./types.js";

export const MAX_ALERT_DETAILS_BYTES = 16 * 1024;
export const alertStatuses = ["open", "reviewing", "escalated", "dismissed"] as const;

/** Allowed review transitions. "dismissed" is final. */
export const alertTransitions: Readonly<
  Record<MonitoringAlertStatus, readonly MonitoringAlertStatus[]>
> = {
  open: ["reviewing", "escalated", "dismissed"],
  reviewing: ["open", "escalated", "dismissed"],
  escalated: ["dismissed"],
  dismissed: [],
};

export function assertAlertStatus(value: MonitoringAlertStatus): void {
  if (!alertStatuses.includes(value)) throw new RangeError("Unknown alert status");
}

export function assertSeverity(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new RangeError("Alert severity must be an integer from 1 to 5");
  }
}

export function assertRaiseAlertInput(input: RaiseMonitoringAlertInput): void {
  if (typeof input.rule_code !== "string" || !/^[A-Z][A-Z0-9_]{2,63}$/.test(input.rule_code)) {
    throw new RangeError("Alert rule code must be an UPPER_SNAKE_CASE identifier");
  }
  assertSeverity(input.severity);
  assertJsonObject(input.details, "Alert details", MAX_ALERT_DETAILS_BYTES);
}
