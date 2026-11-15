module "secrets" {
  source = "../../modules/secrets"

  project_id          = var.project_id
  region              = var.region
  name_prefix         = var.name_prefix
  deletion_protection = true

  secrets = {
    migration_database_url = {
      readers = {
        migrations = module.identity.accounts.migrations.member
      }
    }
  }

  labels = {
    application = "checkout"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["secretmanager.googleapis.com"],
  ]
}