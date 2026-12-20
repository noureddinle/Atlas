variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_account_id" {
  description = "AWS account that owns the topic and the queues."
  type        = string
  nullable    = false
}

variable "webhook_queue" {
  description = "Delivery settings of the webhook queue. The visibility timeout must exceed the time the consumer needs to commit one message."
  type = object({
    visibility_timeout_seconds = number
    message_retention_days     = number
    max_receive_count          = number
  })
  nullable = false

  validation {
    condition     = var.webhook_queue.visibility_timeout_seconds >= 30 && var.webhook_queue.visibility_timeout_seconds <= 43200
    error_message = "visibility_timeout_seconds must be between 30 and 43200."
  }

  validation {
    condition     = var.webhook_queue.message_retention_days >= 1 && var.webhook_queue.message_retention_days < 14
    error_message = "message_retention_days must be at least 1 and below the 14 days of the dead-letter queues."
  }

  validation {
    condition     = var.webhook_queue.max_receive_count >= 3 && var.webhook_queue.max_receive_count <= 1000
    error_message = "max_receive_count must be between 3 and 1000, so one failed deployment does not drain the queue."
  }
}
