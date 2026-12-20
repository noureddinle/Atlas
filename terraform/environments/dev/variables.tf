# Optional parts of the platform are objects that default to null. Null means not created.

# --- Account and foundation ---------------------------------------------------------------------

variable "aws_account_id" {
  description = "AWS account of this environment. Credentials for any other account are refused."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "aws_account_id must be a 12-digit AWS account ID."
  }
}

variable "aws_region" {
  description = "AWS region of this environment."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]{2}(-[a-z]+)+-[0-9]$", var.aws_region))
    error_message = "aws_region must be an AWS region code such as eu-west-3."
  }
}

variable "environment" {
  description = "Environment name, used in every resource name."
  type        = string
  default     = "dev"
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9]{1,7}$", var.environment))
    error_message = "environment must be 2 to 8 lowercase letters or digits, so load balancer names stay within 32 characters."
  }
}

variable "network" {
  description = "VPC layout. nat_gateway_mode none costs nothing but leaves tasks without internet access, so every workload requires single or per_az. Add webhook_delivery_ports if merchants use endpoints on other ports."
  type = object({
    vpc_cidr               = string
    availability_zones     = list(string)
    nat_gateway_mode       = optional(string, "none")
    interface_endpoints    = optional(set(string), [])
    webhook_delivery_ports = optional(set(number), [443])
  })
  nullable = false
}

variable "cpu_architecture" {
  description = "CPU architecture of the Fargate images. The existing image builds target linux/amd64."
  type        = string
  default     = "X86_64"
  nullable    = false
}

variable "container_insights" {
  description = "CloudWatch Container Insights: disabled, enabled or enhanced. Billed per metric unless disabled."
  type        = string
  default     = "disabled"
  nullable    = false
}

variable "log_retention_days" {
  description = "Days to keep container logs."
  type        = number
  default     = 30
  nullable    = false

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731], var.log_retention_days)
    error_message = "log_retention_days must be a period that CloudWatch supports, for example 30 or 90."
  }
}

variable "github_actions" {
  description = "GitHub Actions access through OIDC. See modules/identity/variables.tf for each field. Null creates no role."
  type = object({
    subject_repository  = string
    oidc_provider_arn   = optional(string)
    publish_branches    = optional(set(string), ["main"])
    release_environment = string
    infrastructure = optional(object({
      environment = string
      policy_arns = set(string)
    }))
  })
  default = null
}

# --- Data stores --------------------------------------------------------------------------------

variable "database" {
  description = "PostgreSQL 16 instance. Null creates none."
  type = object({
    instance_class        = optional(string, "db.t4g.small")
    allocated_gb          = optional(number, 20)
    maximum_gb            = optional(number, 100)
    multi_az              = optional(bool, false)
    backup_retention_days = optional(number, 7)
    deletion_protection   = optional(bool, true)
    apply_immediately     = optional(bool, false)
    log_exports           = optional(set(string), [])
  })
  default = null
}

variable "redis" {
  description = "Valkey cache. Null creates none. Increase auth_token_version to apply a new redis_auth_token."
  type = object({
    node_type                  = optional(string, "cache.t4g.micro")
    node_count                 = optional(number, 1)
    snapshot_retention_days    = optional(number, 0)
    auth_token_version         = optional(number, 1)
    auth_token_update_strategy = optional(string, "ROTATE")
  })
  default = null
}

variable "redis_auth_token" {
  description = "AUTH token of the cache, required for every plan and apply while redis is set. Pass it as TF_VAR_redis_auth_token, never in a file. Terraform does not store it."
  type        = string
  default     = null
  ephemeral   = true
  sensitive   = true

  validation {
    condition     = var.redis == null || var.redis_auth_token != null
    error_message = "Set TF_VAR_redis_auth_token from the redis-auth-token secret. See \"Secret provisioning\" in terraform/README.md."
  }
}

variable "webhook_queue" {
  description = "Delivery settings of the queue that feeds the webhooks service."
  type = object({
    visibility_timeout_seconds = optional(number, 60)
    message_retention_days     = optional(number, 4)
    max_receive_count          = optional(number, 10)
  })
  default  = {}
  nullable = false
}

variable "optional_secrets" {
  description = "Optional secrets to create and inject. Give each one a value before enabling a service that reads it."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition = alltrue([
      for name in var.optional_secrets : contains([
        "embeddings-api-key", "gemma-api-key", "hugging-face-token", "kyb-policy", "tavily-api-key", "whisper-api-key",
      ], name)
    ])
    error_message = "optional_secrets accepts embeddings-api-key, gemma-api-key, hugging-face-token, kyb-policy, tavily-api-key and whisper-api-key."
  }
}

# --- Domain, public access and email ------------------------------------------------------------

variable "domain" {
  description = <<-EOT
    Domain of this environment. Atlas uses api.NAME and voice.NAME publicly and *.internal.NAME
    inside the VPC. Set hosted_zone_id for an existing Route 53 zone or create_hosted_zone for a
    new one. For DNS hosted elsewhere set neither, and supply issued ACM certificates instead.
  EOT
  type = object({
    name                     = string
    hosted_zone_id           = optional(string)
    create_hosted_zone       = optional(bool, false)
    certificate_arn          = optional(string)
    internal_certificate_arn = optional(string)
  })
  default = null

  validation {
    condition     = var.domain == null || can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.domain.name))
    error_message = "domain.name must be a lowercase domain name."
  }

  validation {
    condition     = var.domain == null || !(try(var.domain.hosted_zone_id, null) != null && try(var.domain.create_hosted_zone, false))
    error_message = "Set either domain.hosted_zone_id or domain.create_hosted_zone, not both."
  }
}

variable "edge" {
  description = "Public HTTPS load balancer. Null keeps every service private."
  type = object({
    allowed_cidrs              = optional(set(string), ["0.0.0.0/0"])
    deletion_protection        = optional(bool, true)
    waf_requests_per_5_minutes = optional(number)
  })
  default = null

  validation {
    condition = var.edge == null || try(
      var.domain.certificate_arn != null || var.domain.hosted_zone_id != null || var.domain.create_hosted_zone,
      false,
    )
    error_message = "edge requires domain with a Route 53 zone, or domain.certificate_arn when DNS is hosted elsewhere."
  }
}

variable "email" {
  description = "Sender of transactional email. ses creates and verifies an SES domain identity; it sends nothing until runtime_adapters.email is set."
  type = object({
    from_address = string
    from_name    = optional(string)
    ses = optional(object({
      domain              = string
      mail_from_subdomain = optional(string, "bounce")
      dkim_domain         = optional(string, "dkim.amazonses.com")
      dmarc_policy        = optional(string)
    }))
  })
  default = null

  validation {
    condition     = var.email == null || can(regex("^[a-z0-9._+-]+@([a-z0-9-]+\\.)+[a-z]{2,}$", var.email.from_address))
    error_message = "email.from_address must be one lowercase email address without a display name."
  }

  validation {
    condition     = try(var.email.from_name, null) == null || can(regex("^[^<>,\"\\r\\n]{1,100}$", var.email.from_name))
    error_message = "email.from_name must not contain quotes, commas, angle brackets or line breaks."
  }

  validation {
    condition     = try(var.email.ses, null) == null || try(endswith(var.email.from_address, "@${var.email.ses.domain}"), false)
    error_message = "email.from_address must belong to email.ses.domain."
  }
}

# --- Application --------------------------------------------------------------------------------

variable "application" {
  description = "Settings shared by the API and the worker. api_public_origin defaults to https://api.DOMAIN. verification enables the Vove identity provider."
  type = object({
    web_origin                   = string
    checkout_public_base_url     = string
    payment_link_public_base_url = string
    payment_link_success_url     = optional(string)
    payment_link_cancel_url      = optional(string)
    api_public_origin            = optional(string)
    job_queue_database_role      = optional(string)
    verification = optional(object({
      environment = string
      public_key  = string
      kyb_flow_id = optional(string)
      kyc_flow_id = optional(string)
    }))
  })
  default = null

  validation {
    condition     = var.application == null || can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$", var.application.web_origin))
    error_message = "application.web_origin must be an exact https origin without a path or trailing slash."
  }

  validation {
    condition     = try(var.application.job_queue_database_role, null) == null || can(regex("^[a-z_][a-z0-9_]{0,62}$", var.application.job_queue_database_role))
    error_message = "application.job_queue_database_role must be a lowercase PostgreSQL role name."
  }

  validation {
    condition     = try(var.application.verification, null) == null || contains(["Sandbox", "Production"], try(var.application.verification.environment, ""))
    error_message = "application.verification.environment must be Sandbox or Production."
  }
}

variable "runtime_adapters" {
  description = <<-EOT
    Declares which AWS adapters exist in the deployed images. The application currently supports
    Google Cloud KMS, Pub/Sub, R2 and Resend only, so every field starts unset. When an adapter is
    released, name the environment variables it reads; Terraform supplies the AWS identifiers.
    `environment` holds its other non-secret settings, such as the provider selector.
  EOT
  type = object({
    kms = optional(object({
      key_variable = string
      environment  = optional(map(string), {})
    }))
    events = optional(object({
      topic_variable        = string
      queue_variable        = string
      publisher_environment = optional(map(string), {})
      consumer_environment  = optional(map(string), {})
    }))
    storage = optional(object({
      bucket_variable = string
      environment     = optional(map(string), {})
    }))
    email = optional(object({
      environment = optional(map(string), {})
    }))
  })
  default  = {}
  nullable = false

  validation {
    condition     = var.runtime_adapters.email == null || try(var.email.ses, null) != null
    error_message = "runtime_adapters.email requires email.ses."
  }
}

variable "migrations" {
  description = "Database migration task definition. Terraform never runs it. Null creates none."
  type = object({
    image_digest = string
    cpu          = optional(number, 256)
    memory       = optional(number, 512)
  })
  default = null

  validation {
    condition     = var.migrations == null || can(regex("^sha256:[0-9a-f]{64}$", var.migrations.image_digest))
    error_message = "migrations.image_digest must be a sha256 digest from ECR."
  }

  validation {
    condition     = var.migrations == null || (var.database != null && var.network.nat_gateway_mode != "none")
    error_message = "migrations requires database and a network.nat_gateway_mode of single or per_az."
  }
}

variable "services" {
  description = <<-EOT
    Application services, each disabled until it is set. image_digest is the sha256 digest pushed to
    ECR. environment adds non-secret tuning variables. language_model and speech_model replace the
    models run by this environment with external ones.
  EOT
  type = object({
    api = optional(object({
      image_digest = string
      cpu          = optional(number, 512)
      memory       = optional(number, 1024)
      min_tasks    = optional(number, 1)
      max_tasks    = optional(number, 3)
      cpu_percent  = optional(number, 60)
      environment  = optional(map(string), {})
    }))
    worker = optional(object({
      image_digest = string
      cpu          = optional(number, 512)
      memory       = optional(number, 1024)
      tasks        = optional(number, 1)
      environment  = optional(map(string), {})
    }))
    webhooks = optional(object({
      image_digest = string
      cpu          = optional(number, 256)
      memory       = optional(number, 512)
      tasks        = optional(number, 1)
      environment  = optional(map(string), {})
    }))
    chat = optional(object({
      image_digest = string
      cpu          = optional(number, 512)
      memory       = optional(number, 1024)
      environment  = optional(map(string), {})
      language_model = optional(object({
        url  = string
        name = string
      }))
      speech_model = optional(object({
        url  = string
        name = string
      }))
    }))
    documents = optional(object({
      image_digest = string
      cpu          = optional(number, 1024)
      memory       = optional(number, 2048)
      min_tasks    = optional(number, 1)
      max_tasks    = optional(number, 2)
      cpu_percent  = optional(number, 60)
      environment  = optional(map(string), {})
      language_model = optional(object({
        url  = string
        name = string
      }))
    }))
  })
  default  = {}
  nullable = false

  validation {
    condition = alltrue([
      for service in values(var.services) : can(regex("^sha256:[0-9a-f]{64}$", service.image_digest)) if service != null
    ])
    error_message = "Every service image_digest must be a sha256 digest from ECR."
  }

  validation {
    condition     = alltrue([for service in values(var.services) : service == null]) || var.network.nat_gateway_mode != "none"
    error_message = "Services pull images and call AWS through NAT. Set network.nat_gateway_mode to single or per_az."
  }

  validation {
    condition     = alltrue([for service in [var.services.api, var.services.worker] : service == null]) || var.application != null
    error_message = "services.api and services.worker require application."
  }

  validation {
    condition     = (var.services.api == null && var.services.worker == null && var.services.webhooks == null) || var.database != null
    error_message = "services.api, services.worker and services.webhooks require database."
  }

  # In production mode the application refuses to start without Google Cloud KMS.
  validation {
    condition     = (var.services.api == null && var.services.worker == null && var.services.webhooks == null) || var.runtime_adapters.kms != null
    error_message = "services.api, services.worker and services.webhooks cannot start on AWS until the application has an AWS KMS adapter. Release it, then set runtime_adapters.kms. See terraform/README.md."
  }

  # The service only accepts Google-signed Pub/Sub pushes today.
  validation {
    condition     = var.services.webhooks == null || var.runtime_adapters.events != null
    error_message = "services.webhooks cannot receive events on AWS until it has an SQS consumer. Release it, then set runtime_adapters.events. See terraform/README.md."
  }

  validation {
    condition     = var.services.api == null || var.redis != null
    error_message = "services.api requires redis: production rate limits and live streams depend on it."
  }

  validation {
    condition     = var.services.api == null || try(var.application.api_public_origin, null) != null || var.domain != null
    error_message = "services.api requires domain or application.api_public_origin."
  }

  validation {
    condition     = (var.services.api == null && var.services.worker == null) || var.email != null
    error_message = "services.api and services.worker require email: the API chooses the sender and the worker delivers."
  }

  # Chat calls the API and the models over HTTPS through the private load balancer.
  validation {
    condition = var.services.chat == null || (
      var.services.api != null &&
      try(var.domain.internal_certificate_arn != null || var.domain.hosted_zone_id != null || var.domain.create_hosted_zone, false)
    )
    error_message = "services.chat requires services.api, and domain with a Route 53 zone or domain.internal_certificate_arn."
  }

  validation {
    condition = var.services.chat == null || (
      (try(var.models.gemma, null) != null || try(var.services.chat.language_model, null) != null) &&
      (try(var.models.whisper, null) != null || try(var.services.chat.speech_model, null) != null)
    )
    error_message = "services.chat requires models.gemma and models.whisper, or language_model and speech_model."
  }

  validation {
    condition     = var.services.documents == null || try(var.models.gemma, null) != null || try(var.services.documents.language_model, null) != null
    error_message = "services.documents requires models.gemma or language_model."
  }
}

variable "models" {
  description = "GPU models, each disabled until it is set. Every enabled model occupies one GPU. max_instances defaults to one instance per model."
  type = object({
    instance_type  = optional(string, "g6.2xlarge")
    max_instances  = optional(number)
    root_volume_gb = optional(number, 150)
    ami_id         = optional(string)
    gemma = optional(object({
      image_digest            = string
      memory_mb               = optional(number, 24576)
      startup_timeout_seconds = optional(number, 2400)
    }))
    whisper = optional(object({
      image_digest            = string
      memory_mb               = optional(number, 16384)
      startup_timeout_seconds = optional(number, 1800)
    }))
    embeddings = optional(object({
      image_digest            = string
      memory_mb               = optional(number, 16384)
      startup_timeout_seconds = optional(number, 1800)
    }))
  })
  default = null

  validation {
    condition     = var.models == null || anytrue([for name in ["gemma", "whisper", "embeddings"] : try(var.models[name], null) != null])
    error_message = "models must enable at least one of gemma, whisper and embeddings."
  }

  validation {
    condition = alltrue([
      for name in ["gemma", "whisper", "embeddings"] :
      try(var.models[name], null) == null || can(regex("^sha256:[0-9a-f]{64}$", var.models[name].image_digest))
    ])
    error_message = "Every model image_digest must be a sha256 digest from ECR."
  }

  validation {
    condition     = var.models == null || var.network.nat_gateway_mode != "none"
    error_message = "Models download their weights through NAT. Set network.nat_gateway_mode to single or per_az."
  }
}

variable "monitoring" {
  description = "Alarms on the enabled resources. Unset thresholds use the defaults of modules/monitoring/variables.tf. Null creates none."
  type = object({
    alert_emails = set(string)
    thresholds = optional(object({
      service_cpu_percent    = optional(number)
      service_memory_percent = optional(number)
      http_5xx_per_5_minutes = optional(number)
      database_cpu_percent   = optional(number)
      database_connections   = optional(number)
      database_free_gb       = optional(number)
      redis_memory_percent   = optional(number)
      oldest_event_seconds   = optional(number)
    }), {})
  })
  default = null
}
