variable "name_prefix" {
  description = "Prefix of every repository name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "repositories" {
  description = "Repositories to create, by workload, with the number of tagged images each one keeps. Keep enough to cover every digest still deployed and every rollback target."
  type = map(object({
    tagged_images_kept = number
  }))
  nullable = false

  validation {
    condition = alltrue([
      for repository in values(var.repositories) :
      repository.tagged_images_kept >= 2 && floor(repository.tagged_images_kept) == repository.tagged_images_kept
    ])
    error_message = "tagged_images_kept must be a whole number of at least 2."
  }
}

variable "untagged_expiry_days" {
  description = "Days before an image without a tag is deleted."
  type        = number
  default     = 14
  nullable    = false

  validation {
    condition     = var.untagged_expiry_days >= 1 && floor(var.untagged_expiry_days) == var.untagged_expiry_days
    error_message = "untagged_expiry_days must be a whole number of at least 1."
  }
}
