variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region that sends the email."
  type        = string
  nullable    = false
}

variable "domain" {
  description = "Domain that Atlas sends email from."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.domain))
    error_message = "domain must be a lowercase domain name."
  }
}

variable "mail_from_subdomain" {
  description = "Label of the bounce domain below `domain`, which aligns SPF with the sender."
  type        = string
  default     = "bounce"
  nullable    = false
}

variable "dkim_domain" {
  description = "Target domain of the DKIM records. A few regions use dkim.<region>.amazonses.com."
  type        = string
  default     = "dkim.amazonses.com"
  nullable    = false
}

variable "dmarc_policy" {
  description = "Value of the _dmarc TXT record. Null publishes none, for domains that already have one."
  type        = string
  default     = null
}
