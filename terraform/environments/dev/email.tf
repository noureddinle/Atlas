locals {
  ses_enabled = try(var.email.ses, null) != null

  # Value of EMAIL_FROM, for example "Atlas <no-reply@example.com>".
  email_from = var.email == null ? null : (
    var.email.from_name == null ? var.email.from_address : "${var.email.from_name} <${var.email.from_address}>"
  )
}

module "email" {
  source = "../../modules/email"
  count  = local.ses_enabled ? 1 : 0

  name_prefix         = local.name_prefix
  aws_region          = var.aws_region
  domain              = var.email.ses.domain
  mail_from_subdomain = var.email.ses.mail_from_subdomain
  dkim_domain         = var.email.ses.dkim_domain
  dmarc_policy        = var.email.ses.dmarc_policy
}
