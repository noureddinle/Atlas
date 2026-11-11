resource "google_sql_database_instance" "main" {
  project             = var.project_id
  region              = var.region
  name                = var.name
  database_version    = "POSTGRES_16"
  deletion_protection = var.deletion_protection

  settings {
    edition                     = "ENTERPRISE"
    tier                        = var.tier
    availability_type           = var.availability_type
    activation_policy           = "ALWAYS"
    deletion_protection_enabled = var.deletion_protection
    retain_backups_on_delete    = true

    disk_type             = "PD_SSD"
    disk_size             = var.storage.initial_size_gb
    disk_autoresize       = true
    disk_autoresize_limit = var.storage.autoresize_limit_gb

    user_labels = merge(var.labels, { managed_by = "terraform" })

    ip_configuration {
      ipv4_enabled       = false
      private_network    = var.private_services_access.network_id
      allocated_ip_range = var.private_services_access.reserved_range_name
      ssl_mode           = "ENCRYPTED_ONLY"
    }

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      start_time                     = var.backups.start_time
      location                       = coalesce(var.backups.location, var.region)
      transaction_log_retention_days = var.backups.transaction_log_retention_days

      backup_retention_settings {
        retained_backups = var.backups.retained_backups
        retention_unit   = "COUNT"
      }
    }

    maintenance_window {
      day          = var.maintenance_window.day
      hour         = var.maintenance_window.hour
      update_track = var.maintenance_window.update_track
    }
  }

  lifecycle {
    # Cloud SQL owns disk growth after creation; do not propose shrinking an
    # automatically expanded disk back to its initial size.
    ignore_changes = [settings[0].disk_size]
  }
}
