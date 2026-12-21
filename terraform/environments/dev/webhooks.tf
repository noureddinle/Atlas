module "webhooks" {
  source = "../../modules/webhooks"
  count  = var.services.webhooks == null ? 0 : 1

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  cluster     = module.cluster.cluster
  image       = "${module.registry.repository_urls["webhooks"]}@${var.services.webhooks.image_digest}"
  compute = {
    cpu          = var.services.webhooks.cpu
    memory       = var.services.webhooks.memory
    architecture = var.cpu_architecture
  }
  task_count     = var.services.webhooks.tasks
  network        = local.service_networks["webhooks"]
  roles          = local.service_roles["webhooks"]
  log_group      = local.log_groups["webhooks"]
  secrets        = local.workload_secrets["webhooks"]
  container_port = module.network.service_ports["webhooks"]
  database_tls   = module.database[0].client_tls

  kms_key_arn             = module.kms.key_arn
  events_queue            = module.events.webhook_queue
  job_queue_database_role = local.job_queue_database_role
  extra_environment       = var.services.webhooks.environment
}
