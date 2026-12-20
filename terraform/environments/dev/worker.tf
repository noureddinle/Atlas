module "worker" {
  source = "../../modules/worker"
  count  = var.services.worker == null ? 0 : 1

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  cluster     = module.cluster.cluster
  image       = "${module.registry.repository_urls["worker"]}@${var.services.worker.image_digest}"
  compute = {
    cpu          = var.services.worker.cpu
    memory       = var.services.worker.memory
    architecture = var.cpu_architecture
  }
  task_count   = var.services.worker.tasks
  network      = local.service_networks["worker"]
  roles        = local.service_roles["worker"]
  log_group    = local.log_groups["worker"]
  secrets      = local.workload_secrets["worker"]
  database_tls = module.database[0].client_tls

  kms_key_arn      = module.kms.key_arn
  files_bucket_arn = module.storage.bucket_arn
  events_topic_arn = module.events.topic_arn
  email = local.ses_enabled ? {
    identity_arn          = module.email[0].identity_arn
    configuration_set_arn = module.email[0].configuration_set_arn
    from_address          = var.email.from_address
  } : null

  settings = {
    web_origin              = var.application.web_origin
    chat_url                = local.private_urls.chat
    job_queue_database_role = local.job_queue_database_role
    documents               = local.documents_settings
    verification            = var.application.verification
  }

  adapter_environment = merge(
    local.kms_environment,
    local.storage_environment,
    var.runtime_adapters.events == null ? {} : merge(
      var.runtime_adapters.events.publisher_environment,
      { (var.runtime_adapters.events.topic_variable) = module.events.topic_arn },
    ),
    var.runtime_adapters.email == null ? {} : var.runtime_adapters.email.environment,
  )
  extra_environment = var.services.worker.environment
}
