output "repository" {
  description = "Repository identifiers and Docker image prefix, ready after configured read/push grants. Contains no images or credentials."
  value = {
    id           = google_artifact_registry_repository.main.id
    name         = google_artifact_registry_repository.main.repository_id
    project_id   = var.project_id
    region       = google_artifact_registry_repository.main.location
    hostname     = "${google_artifact_registry_repository.main.location}-docker.pkg.dev"
    image_prefix = "${google_artifact_registry_repository.main.location}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.main.repository_id}"
  }

  depends_on = [
    google_artifact_registry_repository_iam_member.reader,
    google_artifact_registry_repository_iam_member.writer,
  ]
}
