resource "google_redis_instance" "main" {
  project        = var.project_id
  region         = var.region
  name           = var.name
  display_name   = var.name
  tier           = var.tier
  memory_size_gb = var.memory_size_gb
  redis_version  = "REDIS_7_2"

  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  authorized_network      = var.private_services_access.network_id
  reserved_ip_range       = var.private_services_access.reserved_range_name
  auth_enabled            = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"
  read_replicas_mode      = "READ_REPLICAS_DISABLED"

  labels = merge(var.labels, { managed_by = "terraform" })

  # Evicting rate-limit keys would reset their counters under memory pressure.
  redis_configs = {
    maxmemory-policy = "noeviction"
  }

  persistence_config {
    persistence_mode = "DISABLED"
  }

  maintenance_policy {
    description = "Weekly maintenance window managed by Terraform."

    weekly_maintenance_window {
      day = var.maintenance_window.day

      start_time {
        hours   = var.maintenance_window.hour
        minutes = 0
        seconds = 0
        nanos   = 0
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}
