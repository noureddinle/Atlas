locals {
  dns_managed = try(var.domain.hosted_zone_id != null || var.domain.create_hosted_zone, false)

  ses_records = local.ses_enabled ? module.email[0].dns_records : {}
  ses_domain_in_zone = try(
    var.email.ses.domain == var.domain.name || endswith(var.email.ses.domain, ".${var.domain.name}"),
    false,
  )
}

# Public names. This module reads the load balancers' outputs and nothing reads its records, so
# certificates, validation records and load balancers never depend on each other in a circle.
module "public_dns" {
  source = "../../modules/dns"
  count  = local.dns_managed ? 1 : 0

  zone = {
    name = var.domain.name
    id   = var.domain.hosted_zone_id
  }

  load_balancer_aliases = merge(
    var.edge != null && var.services.api != null ? { (local.hostnames.api) = module.public_edge[0].alias } : {},
    var.edge != null && local.chat_enabled ? { (local.hostnames.voice) = module.public_edge[0].alias } : {},
  )

  records = merge(
    local.ses_domain_in_zone ? local.ses_records : {},
    var.edge == null ? {} : module.public_edge[0].certificate_validation_records,
    # Certificates for private names are still validated publicly.
    local.chat_enabled ? module.private_edge[0].certificate_validation_records : {},
  )
}

module "private_dns" {
  source = "../../modules/dns"
  count  = local.chat_enabled ? 1 : 0

  zone = {
    name    = local.hostnames.private_zone
    vpc_ids = [module.network.vpc_id]
  }

  load_balancer_aliases = {
    for name in concat(["api"], local.private_models) :
    local.hostnames["private_${name}"] => module.private_edge[0].alias
  }
}
