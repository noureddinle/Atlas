# Monitoring alerts

Import from `@software/db/repositories/monitoring-alerts`. Alerts are internal
compliance and risk records. Never expose them to merchants, merchant APIs or
assistant tools.

`raiseMonitoringAlert` is for rules engines and workers. It takes an
UPPER_SNAKE_CASE rule code, a severity from 1 to 5, rule evidence (JSON object,
at most 16 KiB; amounts as strings, no PII or secrets) and optional subject
references: wallet, payment, payout, ledger transaction. Every reference must
belong to the alert's merchant and be live (test-mode activity is refused).
There is at most one open or reviewing alert per merchant, rule and subject: a
rule firing again returns the existing alert (`created: false`). Raising is
serialized per merchant and rule with a transaction-scoped advisory lock and
locks the existing alert, so an alert being dismissed at that moment is never
reused: a new one is raised instead.

Audit records for alerts carry no `merchant_id`, so they never appear in the
merchant's own audit log (no "tipping off"). The alert itself links the
merchant; find its history by target `monitoring_alert:<id>`.

`changeMonitoringAlertStatus` drives the review workflow, optimistic on the
status the reviewer saw:

- `open` → `reviewing`, `escalated` or `dismissed`;
- `reviewing` → `open` (unassign), `escalated` or `dismissed`;
- `escalated` → `dismissed`;
- `dismissed` is final.

Only staff users or the system may review; API keys are refused. The reviewer
is stored on the alert and every change is audited (internally) with its
from/to status.

`listMonitoringAlertQueue` is the review queue (oldest first, open and
reviewing by default, optional minimum severity). `listMerchantMonitoringAlerts`
is one merchant's history.
