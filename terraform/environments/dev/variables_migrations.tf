variable "migration_image_digest" {
  description = "Published migration image digest, including the sha256: prefix."
  type        = string
  nullable    = false
}

variable "cloud_sql_proxy_image" {
  description = "Complete Cloud SQL Auth Proxy v2 image reference pinned with @sha256."
  type        = string
  nullable    = false
}

variable "migration_database_secret_version" {
  description = "Numeric Secret Manager version containing the migration database URL."
  type        = string
  nullable    = false
}

variable "release_iam_member" {
  description = "IAM principal allowed to execute migrations, such as user:you@example.com."
  type        = string
  nullable    = false
}