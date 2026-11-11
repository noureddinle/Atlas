resource "google_kms_key_ring" "main" {
  project  = var.project_id
  location = var.region
  name     = var.name

  lifecycle {
    prevent_destroy = true
  }
}
