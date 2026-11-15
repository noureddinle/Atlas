module "database" {
  source = "../../modules/database"

  project_id    = var.project_id
  region        = var.region
  name          = "${var.name_prefix}-postgres"
  database_name = var.database.name

  private_services_access = module.network.private_services_access
  tier                    = var.database.tier
  availability_type       = var.database.availability_type
  storage                 = var.database.storage
  deletion_protection     = true

  labels = {
    application = "checkout"
    environment = "dev"
  }

  depends_on = [google_project_service.required]
}
