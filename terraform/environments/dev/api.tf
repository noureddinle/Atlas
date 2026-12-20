module "api" {
  source = "../../modules/api"
  count  = var.services.api == null ? 0 : 1

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  cluster     = module.cluster.cluster
  image       = "${module.registry.repository_urls["api"]}@${var.services.api.image_digest}"
  compute = {
    cpu          = var.services.api.cpu
    memory       = var.services.api.memory
    architecture = var.cpu_architecture
  }
  scaling = {
    min_tasks   = var.services.api.min_tasks
    max_tasks   = var.services.api.max_tasks
    cpu_percent = var.services.api.cpu_percent
  }
  network        = local.service_networks["api"]
  roles          = local.service_roles["api"]
  log_group      = local.log_groups["api"]
  secrets        = local.workload_secrets["api"]
  container_port = module.network.service_ports["api"]
  database_tls   = module.database[0].client_tls

  target_group_arns = merge(
    var.edge == null ? {} : { public = module.public_edge[0].target_group_arns["api"] },
    local.chat_enabled ? { private = module.private_edge[0].target_group_arns["api"] } : {},
  )

  kms_key_arn      = module.kms.key_arn
  files_bucket_arn = module.storage.bucket_arn

  settings = {
    web_origin                   = var.application.web_origin
    api_public_origin            = local.api_public_origin
    checkout_public_base_url     = var.application.checkout_public_base_url
    payment_link_public_base_url = var.application.payment_link_public_base_url
    payment_link_success_url     = var.application.payment_link_success_url
    payment_link_cancel_url      = var.application.payment_link_cancel_url
    trusted_proxy_cidrs          = module.network.public_subnet_cidrs
    chat_url                     = local.private_urls.chat
    email_from                   = local.email_from
    job_queue_database_role      = local.job_queue_database_role
    documents                    = local.documents_settings
    verification                 = var.application.verification
  }

  adapter_environment = merge(local.kms_environment, local.storage_environment)
  extra_environment   = var.services.api.environment
}
