variable "name_prefix" {
  description = "Prefix of every alarm name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_account_id" {
  description = "AWS account that owns the alarms."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region of the monitored resources."
  type        = string
  nullable    = false
}

variable "alert_emails" {
  description = "Addresses that receive alerts. Each one must confirm the subscription AWS sends it."
  type        = set(string)
  nullable    = false
}

variable "cluster" {
  description = "ECS cluster that runs the services."
  type = object({
    arn  = string
    name = string
  })
  nullable = false
}

variable "services" {
  description = "Enabled services, by workload, and the number of tasks each one must keep running."
  type = map(object({
    service_name  = string
    minimum_tasks = number
  }))
  nullable = false
}

variable "load_balancers" {
  description = "CloudWatch identifiers of each load balancer and its target groups (edge module output)."
  type = map(object({
    load_balancer = string
    target_groups = map(string)
  }))
  nullable = false
}

variable "database" {
  description = "RDS instance to watch. Null creates no database alarm."
  type = object({
    identifier = string
  })
  default = null
}

variable "redis" {
  description = "Cache nodes to watch. Null creates no cache alarm."
  type = object({
    node_ids = list(string)
  })
  default = null
}

variable "queues" {
  description = "Event queues to watch. Null creates no queue alarm."
  type = object({
    webhooks    = string
    failed      = string
    undelivered = string
  })
  default = null
}

variable "thresholds" {
  description = "Alarm thresholds."
  type = object({
    service_cpu_percent    = optional(number, 85)
    service_memory_percent = optional(number, 85)
    http_5xx_per_5_minutes = optional(number, 10)
    database_cpu_percent   = optional(number, 85)
    database_connections   = optional(number, 120)
    database_free_gb       = optional(number, 4)
    redis_memory_percent   = optional(number, 75)
    oldest_event_seconds   = optional(number, 300)
  })
  default  = {}
  nullable = false
}
