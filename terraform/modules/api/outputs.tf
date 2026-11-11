output "service" {
  description = "Cloud Run API identifiers and generated URL, ready after configured private invocation grants."
  value = {
    id                    = google_cloud_run_v2_service.api.id
    name                  = google_cloud_run_v2_service.api.name
    uri                   = google_cloud_run_v2_service.api.uri
    region                = google_cloud_run_v2_service.api.location
    service_account_email = var.service_account.email
  }

  depends_on = [google_cloud_run_v2_service_iam_member.invoker]
}
