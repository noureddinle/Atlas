resource "google_project_iam_member" "cloud_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = var.service_account.member

  condition {
    title       = "${var.name}-database"
    description = "Allow the webhooks proxy to connect only to its PostgreSQL instance."
    expression  = "resource.name == 'projects/${var.project_id}/instances/${local.cloud_sql_instance}' && resource.type == 'sqladmin.googleapis.com/Instance'"
  }
}

# The push identity is the only principal that may invoke the service.
resource "google_cloud_run_v2_service_iam_member" "push_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.webhooks.name
  role     = "roles/run.invoker"
  member   = var.push_service_account.member
}

# Moving a message to the dead-letter topic acknowledges it here, so the
# Pub/Sub service agent needs this grant; the events module grants the publish
# side on the dead-letter topic.
resource "google_pubsub_subscription_iam_member" "dead_letter_forwarder" {
  project      = var.project_id
  subscription = google_pubsub_subscription.events.name
  role         = "roles/pubsub.subscriber"
  member       = var.event_bus.service_agent
}