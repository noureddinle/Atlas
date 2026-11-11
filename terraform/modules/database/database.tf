resource "google_sql_database" "application" {
  project   = var.project_id
  instance  = google_sql_database_instance.main.name
  name      = var.database_name
  charset   = "UTF8"
  collation = "en_US.UTF8"

  # Removing this resource from Terraform must not issue DROP DATABASE.
  deletion_policy = "ABANDON"
}
