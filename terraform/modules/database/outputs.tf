output "instance" {
  description = "Instance identifiers and private address, ready after the application database exists. Contains no credentials."
  value = {
    id                 = google_sql_database_instance.main.id
    name               = google_sql_database_instance.main.name
    project_id         = var.project_id
    region             = google_sql_database_instance.main.region
    database_version   = google_sql_database_instance.main.database_version
    connection_name    = google_sql_database_instance.main.connection_name
    private_ip_address = google_sql_database_instance.main.private_ip_address
  }

  depends_on = [google_sql_database.application]
}

output "database" {
  description = "Application database identifiers for runtime and migration configuration."
  value = {
    id   = google_sql_database.application.id
    name = google_sql_database.application.name
  }
}
