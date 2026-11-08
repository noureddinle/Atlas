const messages = {
  merchant_not_found: "Alert merchant does not exist",
  reference_mismatch: "An alert reference does not exist or belongs to another merchant",
  test_mode_subject: "Alerts apply to live activity only; a referenced record is in test mode",
  alert_not_found: "Alert does not exist",
  stale_status: "Alert status changed since it was read",
  invalid_transition: "This alert status change is not allowed",
  actor_not_allowed: "Only staff users or the system may review alerts",
} as const;

export class MonitoringAlertError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "MonitoringAlertError";
  }
}
