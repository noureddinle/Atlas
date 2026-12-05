module "kms" {
  source = "../../modules/kms"

  project_id = var.project_id
  region     = var.region
  name       = var.name_prefix

  key_users = {
    api      = module.identity.accounts.api.member
    worker   = module.identity.accounts.worker.member
    webhooks = module.identity.accounts.webhooks.member
  }

  labels = {
    application = "atlas"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["cloudkms.googleapis.com"],
  ]
}