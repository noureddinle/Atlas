resource "google_service_account" "workload" {
  for_each = {
    api        = "Fastify merchant API runtime."
    web        = "Next.js dashboard runtime without database or model permissions."
    worker     = "Continuous background worker runtime."
    assistant  = "Python assistant chat and voice runtime."
    gemma      = "Gemma model inference runtime."
    whisper    = "Whisper speech recognition runtime."
    migrations = "Controlled PostgreSQL schema migrations."
  }

  project      = var.project_id
  account_id   = "${var.name_prefix}-${each.key}"
  display_name = "${var.name_prefix} ${each.key}"
  description  = "${each.value} Managed by Terraform."

  lifecycle {
    prevent_destroy = true
  }
}
