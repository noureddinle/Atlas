module "identity" {
  source = "../../modules/identity"

  project_id  = var.project_id
  name_prefix = var.name_prefix

  depends_on = [
    google_project_service.required["iam.googleapis.com"],
  ]
}