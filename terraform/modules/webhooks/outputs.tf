output "service" {
  description = "Cloud Run webhooks service identifiers and generated URL, ready after the push invoker grant."
  value = {
    id                    = google_cloud_run_v2_service.webhooks.id
    name                  = google_cloud_run_v2_service.webhooks.name
    uri                   = google_cloud_run_v2_service.webhooks.uri
    region                = google_cloud_run_v2_service.webhooks.location
    service_account_email = var.service_account.email
  }

  depends_on = [google_cloud_run_v2_service_iam_member.push_invoker]
}

output "subscription" {
  description = "Push subscription identifiers, ready after the dead-letter forwarding grant."
  value = {
    id                         = google_pubsub_subscription.events.id
    name                       = google_pubsub_subscription.events.name
    push_service_account_email = var.push_service_account.email
  }

  depends_on = [google_pubsub_subscription_iam_member.dead_letter_forwarder]
}