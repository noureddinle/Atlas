# In a composed environment, keep API activation in that root's services.tf.
# Never manage these same API activation resources from a second state.
resource "google_project_service" "frontend" {
  for_each = toset([
    "compute.googleapis.com",
    "run.googleapis.com",
    "storage.googleapis.com",
  ])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

module "web" {
  source = "../../modules/web"

  project_id      = var.project_id
  region          = var.region
  name            = "${var.name_prefix}-web"
  image           = var.web_image
  service_account = var.web_service_account
  app_origin      = "https://${var.domains.app}"
  capacity        = var.web_capacity

  depends_on = [google_project_service.frontend]
}

module "interface" {
  source = "../../modules/interface"

  project_id = var.project_id
  name       = var.interface_bucket_name
  location   = var.region
  publishers = var.interface_publishers

  depends_on = [google_project_service.frontend]
}

module "edge" {
  source = "../../modules/edge"

  project_id = var.project_id
  region     = var.region
  name       = "${var.name_prefix}-edge"
  domains    = var.domains
  cloud_run = {
    web = module.web.service
    api = var.api_service
  }
  interface_bucket = module.interface.bucket

  depends_on = [google_project_service.frontend]
}
