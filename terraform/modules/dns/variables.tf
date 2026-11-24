variable "zone_id" {
  description = "Existing Cloudflare zone ID that owns the DNS records."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "Use the 32-character lowercase hexadecimal Cloudflare zone ID."
  }
}

variable "zone_name" {
  description = "Zone hostname, such as example.com, without a scheme or trailing dot."
  type        = string
  nullable    = false

  validation {
    condition = (
      length(var.zone_name) <= 253 &&
      can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.zone_name))
    )
    error_message = "Use a lowercase DNS hostname without a scheme, port, wildcard, path or trailing dot."
  }
}