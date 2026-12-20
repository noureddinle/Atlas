# The whole environment, stage by stage. Plan only, against a mocked provider.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  aws_account_id = "123456789012"
  aws_region     = "eu-test-1"
  network = {
    vpc_cidr           = "10.20.0.0/16"
    availability_zones = ["eu-test-1a", "eu-test-1b"]
    nat_gateway_mode   = "single"
  }

  # Placeholders with a valid shape. Nothing with these values exists.
  redis_auth_token = "test-only-token-0123456789"
  application = {
    web_origin                   = "https://app.example.com"
    checkout_public_base_url     = "https://pay.example.com"
    payment_link_public_base_url = "https://pay.example.com/links"
    api_public_origin            = "https://api.example.com"
  }
  email = { from_address = "no-reply@example.com", from_name = "Atlas" }
  runtime_adapters = {
    kms    = { key_variable = "TEST_KMS_KEY", environment = { CRYPTO_KEY_PROVIDER = "test-kms" } }
    events = { topic_variable = "TEST_TOPIC", queue_variable = "TEST_QUEUE" }
  }
}

run "foundation_only" {
  command = plan

  variables {
    network = {
      vpc_cidr           = "10.20.0.0/16"
      availability_zones = ["eu-test-1a", "eu-test-1b"]
    }
    application      = null
    email            = null
    redis_auth_token = null
    runtime_adapters = {}
  }

  assert {
    condition = alltrue([for modules in [
      module.database, module.redis, module.migrations, module.email,
      module.api, module.worker, module.webhooks, module.chat, module.documents, module.models,
      module.public_edge, module.private_edge, module.public_dns, module.private_dns, module.monitoring,
    ] : length(modules) == 0])
    error_message = "The foundation must not create any optional part."
  }

  assert {
    condition     = length(output.outbound_ips) == 0
    error_message = "The foundation must not create a NAT gateway."
  }

  assert {
    condition     = length(output.repository_urls) == 9 && output.github_role_arns == {}
    error_message = "The foundation must create nine repositories and no GitHub role."
  }
}

run "data_stores_and_migrations" {
  command = plan

  variables {
    database   = {}
    redis      = {}
    migrations = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" }
  }

  assert {
    condition     = length(module.database) == 1 && length(module.redis) == 1 && length(module.migrations) == 1
    error_message = "The data stage must create the database, the cache and the migration task."
  }

  assert {
    condition     = length(module.api) + length(module.worker) + length(module.webhooks) + length(module.chat) + length(module.documents) == 0
    error_message = "The data stage must not start any service."
  }

  assert {
    condition     = output.migration_task.container_name == "migrations" && jsondecode(output.migration_task.network_configuration).awsvpcConfiguration.assignPublicIp == "DISABLED"
    error_message = "The migration task must run privately."
  }

  assert {
    condition     = output.database.url_parameters == "sslmode=verify-full&sslrootcert=/etc/rds-ca/bundle.pem"
    error_message = "The documented database URL must verify the server certificate."
  }
}

run "database_without_redis" {
  command = plan

  variables {
    database         = {}
    redis_auth_token = null
  }

  assert {
    condition     = length(module.database) == 1 && length(module.redis) == 0 && output.redis == null
    error_message = "The database must not require a cache."
  }
}

run "api_alone" {
  command = plan

  variables {
    database = {}
    redis    = {}
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }

  assert {
    condition     = length(module.api) == 1 && length(module.worker) + length(module.webhooks) + length(module.chat) + length(module.documents) == 0
    error_message = "Only the API must be created."
  }

  assert {
    condition     = length(module.public_edge) == 0 && length(module.private_edge) == 0
    error_message = "The API must not become reachable without edge."
  }

  assert {
    condition = sort(keys(local.workload_secrets["api"])) == tolist([
      "AI_SERVICE_SECRET", "API_KEY_PEPPER", "BLIND_INDEX_KEY", "CHAT_TOOL_SIGNING_KEY", "DATABASE_URL", "REDIS_URL",
    ])
    error_message = "The API must receive exactly the secrets its configuration requires."
  }

  assert {
    condition     = local.documents_settings == null
    error_message = "Documents settings must be absent while the service is disabled."
  }

  assert {
    condition     = local.job_queue_database_role == "atlas_jobs"
    error_message = "Queue connections must default to the owner created by roles.sql."
  }
}

run "worker_alone_without_redis" {
  command = plan

  variables {
    database         = {}
    redis_auth_token = null
    services         = { worker = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }

  assert {
    condition     = length(module.worker) == 1 && length(module.api) == 0
    error_message = "Only the worker must be created."
  }

  assert {
    condition     = !contains(keys(local.workload_secrets["worker"]), "REDIS_URL") && contains(keys(local.workload_secrets["worker"]), "RESEND_API_KEY")
    error_message = "The worker must skip REDIS_URL without a cache and use Resend without an SES adapter."
  }
}

run "webhooks_alone" {
  command = plan

  variables {
    database    = {}
    application = null
    email       = null
    services    = { webhooks = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
    monitoring  = { alert_emails = [] }
  }

  assert {
    condition     = length(module.webhooks) == 1 && sort(keys(local.workload_secrets["webhooks"])) == tolist(["DATABASE_URL"])
    error_message = "Webhooks must receive the database URL and nothing else."
  }

  assert {
    condition     = local.job_queue_database_role == "atlas_jobs"
    error_message = "Standalone webhooks must also use the shared pg-boss owner."
  }
}

run "documents_with_an_external_model" {
  command = plan

  variables {
    application = null
    email       = null
    services = {
      documents = {
        image_digest   = "sha256:0000000000000000000000000000000000000000000000000000000000000001"
        language_model = { url = "https://models.example.com/v1", name = "example" }
      }
    }
  }

  assert {
    condition     = length(module.documents) == 1 && length(module.models) == 0 && length(module.database) == 0
    error_message = "Documents must work without GPU models or a database."
  }
}

run "one_model" {
  command = plan

  variables {
    models = { whisper = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }

  assert {
    condition     = sort(keys(local.enabled_models)) == tolist(["whisper"]) && length(module.models) == 1 && length(module.chat) == 0
    error_message = "Each model must be independent of the others and of chat."
  }
}

run "everything" {
  command = plan

  variables {
    database = {}
    redis    = {}
    domain   = { name = "example.com", hosted_zone_id = "Z0123456789ABC" }
    edge = {
      waf_requests_per_5_minutes = 2000
    }
    email = {
      from_address = "no-reply@example.com"
      ses          = { domain = "example.com", dmarc_policy = "v=DMARC1; p=none" }
    }
    optional_secrets = ["gemma-api-key", "tavily-api-key", "embeddings-api-key"]
    migrations       = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" }
    services = {
      api       = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000002" }
      worker    = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000003" }
      webhooks  = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000004" }
      chat      = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000005" }
      documents = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000006" }
    }
    models = {
      gemma      = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000007" }
      whisper    = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000008" }
      embeddings = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000009" }
    }
    monitoring = { alert_emails = ["ops@example.com"], thresholds = { database_free_gb = 8 } }
    github_actions = {
      subject_repository  = "example-owner/example-repository"
      release_environment = "dev"
    }
  }

  # SES tokens are generated by AWS.
  override_resource {
    target          = module.email[0].aws_sesv2_email_identity.domain
    override_during = plan
    values = {
      dkim_signing_attributes = { tokens = ["token-a", "token-b", "token-c"] }
    }
  }

  assert {
    condition = [
      module.cluster.cluster.name, module.api[0].service_name, module.worker[0].service_name, module.webhooks[0].service_name,
      module.chat[0].service_name, module.documents[0].service_name, module.models[0].service_names["gemma"],
      module.database[0].identifier, output.application_key_alias,
      ] == [
      "atlas-dev", "atlas-dev-api", "atlas-dev-worker", "atlas-dev-webhooks",
      "atlas-dev-chat", "atlas-dev-documents", "atlas-dev-gemma",
      "atlas-dev-postgres", "alias/atlas-dev-application",
    ]
    error_message = "Every name must follow atlas-<environment>-<resource>."
  }

  assert {
    condition     = length(module.public_edge) == 1 && length(module.private_edge) == 1 && length(module.public_dns) == 1 && length(module.private_dns) == 1
    error_message = "The complete platform needs both load balancers and both DNS zones."
  }

  assert {
    condition     = sort(keys(module.public_edge[0].target_group_arns)) == tolist(["api", "chat"]) && sort(keys(module.private_edge[0].target_group_arns)) == tolist(["api", "gemma", "whisper"])
    error_message = "Each load balancer must front only the services that need it."
  }

  assert {
    condition = sort(keys(module.public_edge[0].certificate_validation_records)) == tolist([
      "acm-api.example.com", "acm-voice.example.com",
    ])
    error_message = "The public certificate must cover the public names only."
  }

  assert {
    condition     = sort(keys(output.email_dns_records)) == tolist(["ses-dkim-0", "ses-dkim-1", "ses-dkim-2", "ses-dmarc", "ses-mail-from-mx", "ses-mail-from-spf"])
    error_message = "SES needs DKIM, MAIL FROM and DMARC records."
  }

  assert {
    condition     = sort(keys(output.github_role_arns)) == tolist(["image-publish", "release"])
    error_message = "The infrastructure role must exist only when its policies are supplied."
  }

  assert {
    condition     = local.workload_secrets["documents"]["INTELLIGENCE_EMBEDDING_API_KEY"] != null && contains(keys(local.workload_secrets["api"]), "INTELLIGENCE_SERVICE_SECRET")
    error_message = "Enabling documents and embeddings must inject their secrets."
  }
}

run "dns_outside_route_53" {
  command = plan

  variables {
    database = {}
    redis    = {}
    domain   = { name = "example.com", certificate_arn = "arn:aws:acm:eu-test-1:123456789012:certificate/11111111-1111-1111-1111-111111111111" }
    edge     = {}
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }

  assert {
    condition     = length(module.public_dns) == 0 && length(module.public_edge) == 1 && module.public_edge[0].certificate_validation_records == {}
    error_message = "An issued certificate must remove every dependency on Route 53."
  }
}
