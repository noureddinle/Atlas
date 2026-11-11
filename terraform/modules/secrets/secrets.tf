resource "google_secret_manager_secret" "main" {
  for_each = var.secrets

  project             = var.project_id
  secret_id           = "${var.name_prefix}-${replace(each.key, "_", "-")}"
  deletion_protection = var.deletion_protection
  labels              = merge(var.labels, { managed_by = "terraform" })

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
}
