locals {
  # GPU memory each model needs on its own card. Gemma's weights alone take about 16 GiB.
  minimum_gpu_memory_mb = {
    gemma      = 22000
    whisper    = 10000
    embeddings = 8000
  }

  enabled_models = {
    for name, enabled in local.models_enabled : name => {
      image                   = "${module.registry.repository_urls[name]}@${var.models[name].image_digest}"
      container_port          = module.network.service_ports[name]
      memory_mb               = var.models[name].memory_mb
      minimum_gpu_memory_mb   = local.minimum_gpu_memory_mb[name]
      startup_timeout_seconds = var.models[name].startup_timeout_seconds
      security_group_id       = module.network.security_group_ids[name]
      secrets                 = local.workload_secrets[name]
      roles                   = local.service_roles[name]
      log_group               = local.log_groups[name]

      # Documents calls Gemma and the embeddings model by private name. Chat needs HTTPS, so it
      # reaches Gemma and Whisper through the private load balancer.
      discoverable = contains(["gemma", "embeddings"], name)
      target_group_arns = local.chat_enabled && contains(["gemma", "whisper"], name) ? {
        private = module.private_edge[0].target_group_arns[name]
      } : {}
    } if enabled
  }
}

module "models" {
  source = "../../modules/models"
  count  = var.models == null ? 0 : 1

  name_prefix    = local.name_prefix
  aws_account_id = var.aws_account_id
  aws_region     = var.aws_region
  cluster        = module.cluster.cluster

  network = {
    subnet_ids                 = module.network.application_subnet_ids
    instance_security_group_id = module.network.security_group_ids["model-instances"]
    discovery_namespace_id     = module.network.discovery_namespace.id
  }
  capacity = {
    instance_type  = var.models.instance_type
    max_instances  = coalesce(var.models.max_instances, length(local.enabled_models))
    root_volume_gb = var.models.root_volume_gb
    ami_id         = var.models.ami_id
  }
  models = local.enabled_models
}
