output "identity_arn" {
  description = "ARN of the verified domain identity."
  value       = aws_sesv2_email_identity.domain.arn
}

output "configuration_set_arn" {
  description = "ARN of the configuration set applied to every message from the domain."
  value       = aws_sesv2_configuration_set.this.arn
}

output "dns_records" {
  description = "Records that verify the domain. Publish them by hand when the domain is not hosted in Route 53."
  value = merge(
    {
      # Easy DKIM always issues three tokens.
      for index in range(3) : "ses-dkim-${index}" => {
        name    = "${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[index]}._domainkey.${var.domain}"
        type    = "CNAME"
        ttl     = 1800
        records = ["${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[index]}.${var.dkim_domain}"]
      }
    },
    {
      ses-mail-from-mx = {
        name    = aws_sesv2_email_identity_mail_from_attributes.domain.mail_from_domain
        type    = "MX"
        ttl     = 1800
        records = ["10 feedback-smtp.${var.aws_region}.amazonses.com"]
      }
      ses-mail-from-spf = {
        name    = aws_sesv2_email_identity_mail_from_attributes.domain.mail_from_domain
        type    = "TXT"
        ttl     = 1800
        records = ["v=spf1 include:amazonses.com ~all"]
      }
    },
    var.dmarc_policy == null ? {} : {
      ses-dmarc = {
        name    = "_dmarc.${var.domain}"
        type    = "TXT"
        ttl     = 1800
        records = [var.dmarc_policy]
      }
    },
  )
}
