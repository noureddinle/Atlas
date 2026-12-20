variable "aws_account_id" {
  description = "AWS account that owns the Terraform state bucket."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "aws_account_id must be a 12-digit AWS account ID."
  }
}

variable "aws_region" {
  description = "AWS region of the Terraform state bucket."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]{2}(-[a-z]+)+-[0-9]$", var.aws_region))
    error_message = "aws_region must be an AWS region code such as eu-west-3."
  }
}

variable "noncurrent_version_retention_days" {
  description = "Days to keep superseded state versions. The ten most recent are always kept."
  type        = number
  default     = 90
  nullable    = false

  validation {
    condition = (
      var.noncurrent_version_retention_days >= 30 &&
      floor(var.noncurrent_version_retention_days) == var.noncurrent_version_retention_days
    )
    error_message = "noncurrent_version_retention_days must be a whole number of at least 30."
  }
}
