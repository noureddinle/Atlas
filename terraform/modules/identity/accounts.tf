resource "google_service_account" "workload" {
  for_each = {
    api        = "Fastify merchant API runtime."
    web        = "Optional external frontend runtime without database or model permissions."
    worker     = "Continuous background worker runtime."
    webhooks   = "Event fan-out and webhook delivery runtime."
    push       = "Pub/Sub push identity, allowed only to invoke the webhooks service."
    chat       = "Python chat and voice runtime."
    gemma      = "Gemma model inference runtime."
    whisper    = "Whisper speech recognition runtime."
    migrations = "Controlled PostgreSQL schema migrations."
    build      = "Cloud Build image builds and artifact publication."
  }

  project = var.project_id
  # Service-account IDs cannot be renamed. Preserve the existing cloud identity
  # while exposing the workload as chat throughout application configuration.
  account_id   = "${var.name_prefix}-${each.key == "chat" ? "assistant" : each.key}"
  display_name = "${var.name_prefix} ${each.key}"
  description  = "${each.value} Managed by Terraform."

  lifecycle {
    prevent_destroy = true
  }
}

moved {
  from = google_service_account.workload["assistant"]
  to   = google_service_account.workload["chat"]
}
