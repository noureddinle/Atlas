module "events" {
  source = "../../modules/events"

  project_id = var.project_id
  region     = var.region
  name       = "${var.name_prefix}-events"

  publishers = {
    worker = module.identity.accounts.worker.member
  }

  debug_subscription = true

  labels = {
    application = "atlas"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["pubsub.googleapis.com"],
  ]
}