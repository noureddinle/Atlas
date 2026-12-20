variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_account_id" {
  description = "AWS account that administers the key."
  type        = string
  nullable    = false
}

variable "rotation_period_days" {
  description = "Days between automatic rotations of the key material. Old material stays available for decryption."
  type        = number
  default     = 365
  nullable    = false

  validation {
    condition     = var.rotation_period_days >= 90 && var.rotation_period_days <= 2560
    error_message = "rotation_period_days must be between 90 and 2560."
  }
}

variable "deletion_window_days" {
  description = "Days during which a scheduled key deletion can still be cancelled."
  type        = number
  default     = 30
  nullable    = false

  validation {
    condition     = var.deletion_window_days >= 7 && var.deletion_window_days <= 30
    error_message = "deletion_window_days must be between 7 and 30."
  }
}
