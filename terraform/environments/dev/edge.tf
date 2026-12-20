locals {
  # Null without a domain; everything that needs a host name also requires one.
  hostnames = {
    api             = var.domain == null ? null : "api.${var.domain.name}"
    voice           = var.domain == null ? null : "voice.${var.domain.name}"
    private_zone    = var.domain == null ? null : "internal.${var.domain.name}"
    private_api     = var.domain == null ? null : "api.internal.${var.domain.name}"
    private_gemma   = var.domain == null ? null : "gemma.internal.${var.domain.name}"
    private_whisper = var.domain == null ? null : "whisper.internal.${var.domain.name}"
  }

  # These limits only work in this order. A chat turn must end before the load balancers close a
  # silent connection, and they must close it before the API (120 s) and vLLM (130 s) do.
  chat_turn_timeout_seconds = 100
  edge_idle_timeout_seconds = 115

  # Live streams last up to 60 seconds, so let them finish during deployments.
  api_target_group = {
    port                 = module.network.service_ports["api"]
    deregistration_delay = 75
  }

  # The private load balancer carries only the calls that the chat service makes over HTTPS.
  private_models = [for name in ["gemma", "whisper"] : name if local.models_enabled[name]]
}

module "public_edge" {
  source = "../../modules/edge"
  count  = var.edge == null ? 0 : 1

  name     = "${local.name_prefix}-public"
  internal = false
  network = {
    vpc_id            = module.network.vpc_id
    subnet_ids        = values(module.network.public_subnet_ids)
    security_group_id = module.network.security_group_ids["public-edge"]
  }

  hostnames       = [local.hostnames.api, local.hostnames.voice]
  certificate_arn = var.domain.certificate_arn

  target_groups = merge(
    var.services.api == null ? {} : { api = local.api_target_group },
    local.chat_enabled ? {
      chat = {
        port                 = module.network.service_ports["chat"]
        deregistration_delay = 30
      }
    } : {},
  )

  # An allowlist: new API prefixes stay private until they are added here.
  rules = merge(
    var.services.api == null ? {} : {
      api = {
        priority     = 100
        target_group = "api"
        hostname     = local.hostnames.api
        paths        = ["/v1/*", "/webhooks/*", "/health"]
      }
      api-oauth-and-mcp = {
        priority     = 110
        target_group = "api"
        hostname     = local.hostnames.api
        paths        = ["/mcp", "/oauth/*", "/.well-known/*"]
      }
    },
    local.chat_enabled ? {
      voice = {
        priority     = 200
        target_group = "chat"
        hostname     = local.hostnames.voice
        paths        = ["/voice/stream"]
      }
    } : {},
  )
  blocked_paths = ["/internal", "/internal/*"]

  idle_timeout_seconds = local.edge_idle_timeout_seconds
  deletion_protection  = var.edge.deletion_protection

  waf = var.edge.waf_requests_per_5_minutes == null ? null : {
    requests_per_5_minutes = var.edge.waf_requests_per_5_minutes
  }
}

module "private_edge" {
  source = "../../modules/edge"
  count  = local.chat_enabled ? 1 : 0

  name     = "${local.name_prefix}-private"
  internal = true
  network = {
    vpc_id            = module.network.vpc_id
    subnet_ids        = values(module.network.application_subnet_ids)
    security_group_id = module.network.security_group_ids["private-edge"]
  }

  hostnames       = concat([local.hostnames.private_api], [for name in local.private_models : local.hostnames["private_${name}"]])
  certificate_arn = var.domain.internal_certificate_arn

  target_groups = merge(
    { api = local.api_target_group },
    {
      for name in local.private_models : name => {
        port                 = module.network.service_ports[name]
        deregistration_delay = 30
      }
    },
  )

  rules = merge(
    {
      api-chat-callbacks = {
        priority     = 100
        target_group = "api"
        hostname     = local.hostnames.private_api
        paths        = ["/internal/chat/*", "/health"]
      }
    },
    {
      for index, name in local.private_models : name => {
        priority     = 200 + index
        target_group = name
        hostname     = local.hostnames["private_${name}"]
        paths        = ["/v1/*"]
      }
    },
  )

  idle_timeout_seconds = local.edge_idle_timeout_seconds
  deletion_protection  = false
}
