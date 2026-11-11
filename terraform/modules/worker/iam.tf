resource "google_project_iam_member" "cloud_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = var.service_account.member

  condition {
    title       = "${var.name}-database"
    description = "Allow the worker proxy to connect only to its PostgreSQL instance."
    expression  = "resource.name == 'projects/${var.project_id}/instances/${local.cloud_sql_instance}' && resource.type == 'sqladmin.googleapis.com/Instance'"
  }
}
