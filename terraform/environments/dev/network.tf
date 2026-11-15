module "network" {
  source = "../../modules/network"

  project_id = var.project_id
  region     = var.region
  name       = var.name_prefix

  cloud_run_subnet_cidr = var.network.cloud_run_subnet_cidr
  inference_subnet_cidr = var.network.inference_subnet_cidr
  private_services_cidr = var.network.private_services_cidr
  nat_enabled           = var.network.nat_enabled

  depends_on = [google_project_service.required]
}
