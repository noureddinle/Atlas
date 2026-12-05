# Pub/Sub pushes every event on the bus to the fan-out endpoint. A failed push
# is retried with backoff and, after the last attempt, moved to the dead-letter
# topic. Neither loses the event: the service's outbox sweep fans out anything
# still unpublished, and a later push of a published event is acknowledged.
resource "google_pubsub_subscription" "events" {
  project = var.project_id
  name    = var.name
  topic   = var.event_bus.topic_id
  labels  = local.labels

  ack_deadline_seconds       = var.request_timeout_seconds
  message_retention_duration = "604800s" # 7 days, the default, stated

  expiration_policy {
    ttl = "" # never expire, even after weeks without events
  }

  retry_policy {
    minimum_backoff = "${var.delivery.minimum_backoff_seconds}s"
    maximum_backoff = "${var.delivery.maximum_backoff_seconds}s"
  }

  dead_letter_policy {
    dead_letter_topic     = var.event_bus.dead_letter_topic_id
    max_delivery_attempts = var.delivery.max_attempts
  }

  push_config {
    push_endpoint = "${google_cloud_run_v2_service.webhooks.uri}/pubsub/events"

    oidc_token {
      service_account_email = var.push_service_account.email
      audience              = local.push_audience
    }
  }

  # The first pushes would be refused until the push identity may invoke.
  depends_on = [google_cloud_run_v2_service_iam_member.push_invoker]
}