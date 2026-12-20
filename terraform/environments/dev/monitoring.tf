module "monitoring" {
  source = "../../modules/monitoring"
  count  = var.monitoring == null ? 0 : 1

  name_prefix    = local.name_prefix
  aws_account_id = var.aws_account_id
  aws_region     = var.aws_region
  cluster        = module.cluster.cluster
  alert_emails   = var.monitoring.alert_emails
  thresholds     = var.monitoring.thresholds

  services = merge(
    { for api in module.api : "api" => { service_name = api.service_name, minimum_tasks = var.services.api.min_tasks } },
    { for worker in module.worker : "worker" => { service_name = worker.service_name, minimum_tasks = var.services.worker.tasks } },
    { for webhooks in module.webhooks : "webhooks" => { service_name = webhooks.service_name, minimum_tasks = var.services.webhooks.tasks } },
    { for chat in module.chat : "chat" => { service_name = chat.service_name, minimum_tasks = 1 } },
    { for documents in module.documents : "documents" => { service_name = documents.service_name, minimum_tasks = var.services.documents.min_tasks } },
    { for name in keys(local.enabled_models) : name => { service_name = module.models[0].service_names[name], minimum_tasks = 1 } },
  )

  load_balancers = merge(
    var.edge == null ? {} : { public = module.public_edge[0].metric_dimensions },
    local.chat_enabled ? { private = module.private_edge[0].metric_dimensions } : {},
  )

  database = var.database == null ? null : { identifier = module.database[0].identifier }
  redis    = var.redis == null ? null : { node_ids = module.redis[0].node_ids }
  queues   = var.services.webhooks == null ? null : module.events.queue_names
}
