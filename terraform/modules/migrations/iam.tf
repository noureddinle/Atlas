resource "google_project_iam_member" "cloud_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = var.service_account.member

  condition {
    title       = "${var.name}-database"
    description = "Allow the migration proxy to connect only to its PostgreSQL instance."
    expression  = "resource.name == 'projects/${var.project_id}/instances/${local.cloud_sql_instance}' && resource.type == 'sqladmin.googleapis.com/Instance'"
  }
}

resource "google_cloud_run_v2_job_iam_member" "executor" {
  for_each = var.executors

  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.migrations.name
  role     = "roles/run.invoker"
  member   = each.value
}
