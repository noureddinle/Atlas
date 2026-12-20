module "chat" {
  source = "../../modules/chat"
  count  = local.chat_enabled ? 1 : 0

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  cluster     = module.cluster.cluster
  image       = "${module.registry.repository_urls["chat"]}@${var.services.chat.image_digest}"
  compute = {
    cpu          = var.services.chat.cpu
    memory       = var.services.chat.memory
    architecture = var.cpu_architecture
  }
  network                = local.service_networks["chat"]
  roles                  = local.service_roles["chat"]
  log_group              = local.log_groups["chat"]
  secrets                = local.workload_secrets["chat"]
  container_port         = module.network.service_ports["chat"]
  discovery_namespace_id = module.network.discovery_namespace.id

  target_group_arns = var.edge == null ? {} : { public = module.public_edge[0].target_group_arns["chat"] }

  # An external model takes precedence over the one this environment runs.
  settings = {
    api_url              = "https://${local.hostnames.private_api}"
    language_model_url   = try(var.services.chat.language_model.url, "https://${local.hostnames.private_gemma}/v1")
    language_model_name  = try(var.services.chat.language_model.name, local.model_names.gemma)
    speech_model_url     = try(var.services.chat.speech_model.url, "https://${local.hostnames.private_whisper}/v1")
    speech_model_name    = try(var.services.chat.speech_model.name, local.model_names.whisper)
    voice_websocket_url  = "wss://${local.hostnames.voice}/voice/stream"
    voice_origins        = [var.application.web_origin]
    turn_timeout_seconds = local.chat_turn_timeout_seconds
  }

  extra_environment = var.services.chat.environment
}
