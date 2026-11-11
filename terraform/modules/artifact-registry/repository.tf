resource "google_artifact_registry_repository" "main" {
  project       = var.project_id
  location      = var.region
  repository_id = var.name
  description   = "Application and model serving container images managed by Terraform."
  format        = "DOCKER"
  mode          = "STANDARD_REPOSITORY"
  labels        = merge(var.labels, { managed_by = "terraform" })

  docker_config {
    immutable_tags = var.immutable_tags
  }

  lifecycle {
    prevent_destroy = true
  }
}
