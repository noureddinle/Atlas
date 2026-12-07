variable "webhooks_release" {
  description = "Published webhooks image and numeric database secret version for the dev service."
  type = object({
    image_digest            = string
    database_secret_version = string
  })
  default = null
}

module "webhooks" {
  source = "../../modules/webhooks"
  count  = var.webhooks_release == null ? 0 : 1

  project_id           = var.project_id
  region               = var.region
  name                 = "${var.name_prefix}-webhooks"
  image                = "${module.artifact_registry.repository.image_prefix}/webhooks@${var.webhooks_release.image_digest}"
  service_account      = module.identity.accounts.webhooks
  push_service_account = module.identity.accounts.push
  kms_key_name         = module.kms.key_name

  vpc = {
    network_id = module.network.network.id
    subnet_id  = module.network.subnets.cloud_run.id
  }

  cloud_sql = {
    connection_name = module.database.instance.connection_name
    proxy_image     = var.cloud_sql_proxy_image
  }

  event_bus = {
    topic_id             = module.events.topic.id
    dead_letter_topic_id = module.events.dead_letter_topic.id
    service_agent        = module.events.pubsub_service_agent
  }

  secret_env = {
    DATABASE_URL = {
      secret  = module.secrets.secrets.webhooks_database_url.secret_id
      version = var.webhooks_release.database_secret_version
    }
  }

  capacity = {
    max_instances = 1
  }

  labels = {
    application = "atlas"
    environment = "dev"
  }

  depends_on = [
    google_project_service.required["run.googleapis.com"],
    module.events,
  ]
}
