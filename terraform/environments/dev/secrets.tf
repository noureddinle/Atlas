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

    api_database_url = {
      readers = {
        api = module.identity.accounts.api.member
      }
    }

    worker_database_url = {
      readers = {
        worker = module.identity.accounts.worker.member
      }
    }


    webhooks_database_url = {
      readers = {
        webhooks = module.identity.accounts.webhooks.member
      }
    }
  }

  labels = {
    application = "atlas"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["secretmanager.googleapis.com"],
  ]
}