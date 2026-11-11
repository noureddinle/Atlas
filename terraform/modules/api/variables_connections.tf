variable "vpc" {
  description = "Ready network/subnet IDs from the network module for Direct VPC egress. ALL_TRAFFIC additionally requires outbound NAT."
  type = object({
    network_id = string
    subnet_id  = string
    egress     = optional(string, "PRIVATE_RANGES_ONLY")
  })
  nullable = false

  validation {
    condition = (
      can(regex("^projects/${var.project_id}/global/networks/[^/]+$", var.vpc.network_id)) &&
      can(regex("^projects/${var.project_id}/regions/${var.region}/subnetworks/[^/]+$", var.vpc.subnet_id))
    )
    error_message = "Use network and subnet resource IDs from this project, with the subnet in the service region."
  }

  validation {
    condition     = contains(["PRIVATE_RANGES_ONLY", "ALL_TRAFFIC"], var.vpc.egress)
    error_message = "VPC egress must be PRIVATE_RANGES_ONLY or ALL_TRAFFIC."
  }
}

variable "cloud_sql" {
  description = "Private PostgreSQL instance connection name and published Cloud SQL Auth Proxy v2 image pinned by digest."
  type = object({
    connection_name = string
    proxy_image     = string
  })
  nullable = false

  validation {
    condition     = can(regex("^${var.project_id}:${var.region}:[a-z][a-z0-9-]*[a-z0-9]$", var.cloud_sql.connection_name))
    error_message = "Use the Cloud SQL connection name PROJECT:REGION:INSTANCE from this project and region."
  }

  validation {
    condition     = can(regex("^(gcr\\.io/cloud-sql-connectors/cloud-sql-proxy|[a-z0-9-]+-docker\\.pkg\\.dev/[a-z][a-z0-9-]+/[a-z0-9][a-z0-9._/-]*)@sha256:[a-f0-9]{64}$", var.cloud_sql.proxy_image))
    error_message = "Pin the official Cloud SQL Auth Proxy image, or an Artifact Registry mirror, using @sha256 and a 64-character lowercase digest."
  }
}

variable "kms_key_name" {
  description = "Ready field-encryption CryptoKey resource name from the KMS module, after the API identity's key grant."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^projects/${var.project_id}/locations/[^/]+/keyRings/[^/]+/cryptoKeys/[^/]+$", var.kms_key_name))
    error_message = "Use a CryptoKey resource name from this project, without a cryptoKeyVersions suffix."
  }
}

variable "redis_tls" {
  description = "Public Memorystore CA bundle and optional TLS server name; the authenticated rediss URL is supplied through Secret Manager."
  type = object({
    ca_bundle  = string
    servername = optional(string)
  })
  nullable = false

  validation {
    condition = (
      can(regex("-----BEGIN CERTIFICATE-----", var.redis_tls.ca_bundle)) &&
      can(regex("-----END CERTIFICATE-----", var.redis_tls.ca_bundle))
    )
    error_message = "Pass the Redis module's PEM TLS CA bundle."
  }

  validation {
    condition     = var.redis_tls.servername == null ? true : can(regex("^[A-Za-z0-9.-]+$", var.redis_tls.servername))
    error_message = "Set a non-empty TLS server name, or omit it."
  }
}
