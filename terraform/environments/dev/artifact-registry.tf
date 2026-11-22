module "artifact_registry" {
  source = "../../modules/artifact-registry"

  project_id = var.project_id
  region     = var.region
  name       = var.name_prefix

  immutable_tags = true

  writers = {
    build = module.identity.accounts.build.member
  }

  labels = {
    application = "atlas"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["artifactregistry.googleapis.com"],
  ]
}