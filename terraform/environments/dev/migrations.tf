module "migrations" {
  source = "../../modules/migrations"

  project_id      = var.project_id
  region          = var.region
  name            = "${var.name_prefix}-migrations"
  image           = "${module.artifact_registry.repository.image_prefix}/migrations@${var.migration_image_digest}"
  service_account = module.identity.accounts.migrations

  vpc = {
    network_id = module.network.network.id
    subnet_id  = module.network.subnets.cloud_run.id
    egress     = "PRIVATE_RANGES_ONLY"
  }

  cloud_sql = {
    connection_name = module.database.instance.connection_name
    proxy_image     = var.cloud_sql_proxy_image
  }

  database_secret = {
    secret  = module.secrets.secrets.migration_database_url.secret_id
    version = var.migration_database_secret_version
  }

  executors = {
    release = var.release_iam_member
  }

  deletion_protection = true

  labels = {
    application = "checkout"
    environment = "dev"
  }

  depends_on = [google_project_service.required]
}