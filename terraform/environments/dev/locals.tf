locals {
  name_prefix = "atlas-${var.environment}"

  # Every workload that runs on ECS. Each gets its own roles, repository and log group, so it can
  # be enabled later without changing anything else.
  workloads = toset(["api", "worker", "webhooks", "chat", "documents", "migrations", "gemma", "whisper", "embeddings"])

  log_groups = {
    for workload in local.workloads : workload => {
      name           = "/${local.name_prefix}/${workload}"
      retention_days = var.log_retention_days
    }
  }

  # Common inputs of the Fargate service modules.
  service_networks = {
    for workload in local.workloads : workload => {
      subnet_ids        = values(module.network.application_subnet_ids)
      security_group_id = module.network.security_group_ids[workload]
    }
  }

  service_roles = {
    for workload in local.workloads : workload => {
      execution_arn = module.identity.execution_role_arns[workload]
      task_arn      = module.identity.task_roles[workload].arn
      task_name     = module.identity.task_roles[workload].name
    }
  }

  # Private HTTP addresses. They resolve while the named service is enabled.
  private_urls = {
    for service in ["chat", "documents", "gemma", "embeddings"] : service =>
    "http://${service}.${module.network.discovery_namespace.name}:${module.network.service_ports[service]}"
  }

  # Names the models answer to: `served-model-name` in apps/models/*/config.yaml.
  model_names = {
    gemma      = "google/gemma-4-E4B-it"
    whisper    = "large-v3"
    embeddings = "atlas-bge-m3-5617a9f"
  }

  models_enabled = {
    for name in ["gemma", "whisper", "embeddings"] : name => try(var.models[name], null) != null
  }

  chat_enabled      = var.services.chat != null
  documents_enabled = var.services.documents != null

  # Database clients, by workload. Chat, documents and the models have no database access.
  database_clients = { for name in ["api", "worker", "webhooks", "migrations"] : name => module.network.security_group_ids[name] }
  redis_clients    = { for name in ["api", "worker"] : name => module.network.security_group_ids[name] }

  # Webhooks can run with no application block. All queue connections share the pg-boss owner.
  job_queue_database_role = coalesce(try(var.application.job_queue_database_role, null), "atlas_jobs")

  # The API and the worker read the same documents settings.
  documents_settings = local.documents_enabled ? {
    url             = local.private_urls.documents
    embedding_model = local.models_enabled.embeddings ? local.model_names.embeddings : null
  } : null

  api_public_origin = try(var.application.api_public_origin, null) != null ? var.application.api_public_origin : (
    var.domain == null ? null : "https://${local.hostnames.api}"
  )

  # What the AWS runtime adapters read, under the variable names declared in runtime_adapters.
  kms_environment = var.runtime_adapters.kms == null ? {} : merge(
    var.runtime_adapters.kms.environment,
    { (var.runtime_adapters.kms.key_variable) = module.kms.key_arn },
  )
  storage_environment = var.runtime_adapters.storage == null ? {} : merge(
    var.runtime_adapters.storage.environment,
    { (var.runtime_adapters.storage.bucket_variable) = module.storage.bucket_name },
  )
}
