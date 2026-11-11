output "job" {
  description = "Migration job identifiers after executor grants. Creating this resource does not execute migrations."
  value = {
    id                    = google_cloud_run_v2_job.migrations.id
    name                  = google_cloud_run_v2_job.migrations.name
    region                = google_cloud_run_v2_job.migrations.location
    service_account_email = var.service_account.email
  }

  depends_on = [google_cloud_run_v2_job_iam_member.executor]
}
