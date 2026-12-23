# Task definitions, runtime permissions and deployment behavior of each service.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name_prefix = "atlas-dev"
  aws_region  = "eu-test-1"
  cluster     = { arn = "arn:aws:ecs:eu-test-1:123456789012:cluster/atlas-dev", name = "atlas-dev" }
  image       = "123456789012.dkr.ecr.eu-test-1.amazonaws.com/test@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  compute     = { cpu = 512, memory = 1024, architecture = "X86_64" }
  network     = { subnet_ids = ["subnet-a", "subnet-b"], security_group_id = "sg-service" }
  roles       = { execution_arn = "arn:aws:iam::123456789012:role/execution", task_arn = "arn:aws:iam::123456789012:role/task", task_name = "task" }
  log_group   = { name = "/atlas-dev/test", retention_days = 30 }
  secrets     = { DATABASE_URL = "arn:aws:secretsmanager:eu-test-1:123456789012:secret:database" }

  database_tls            = { ca_directory = "/etc/rds-ca", download_command = ["node", "-e", "download"] }
  database_url_secret_arn = "arn:aws:secretsmanager:eu-test-1:123456789012:secret:database"
  kms_key_arn             = "arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000"
  files_bucket_arn        = "arn:aws:s3:::files"
  files_bucket_name       = "files"
  events_topic_arn        = "arn:aws:sns:eu-test-1:123456789012:events"
  events_queue = {
    arn = "arn:aws:sqs:eu-test-1:123456789012:webhooks"
    url = "https://sqs.eu-test-1.amazonaws.com/123456789012/webhooks"
  }
  discovery_namespace_id = "ns-test"
  container_port         = 8080
  task_count             = 1
  target_group_arns      = {}
  scaling                = { min_tasks = 1, max_tasks = 3, cpu_percent = 60 }
}

run "migrations" {
  command = plan
  module {
    source = "../../modules/migrations"
  }

  assert {
    condition     = jsondecode(aws_ecs_task_definition.this.container_definitions)[1].command == ["node", "dist/cli/migrate.js", "up"]
    error_message = "The task must run the migration CLI directly against PostgreSQL."
  }

  assert {
    condition = (
      jsondecode(aws_ecs_task_definition.this.container_definitions)[1].secrets == [{ name = "DATABASE_URL", valueFrom = "arn:aws:secretsmanager:eu-test-1:123456789012:secret:database" }] &&
      !can(jsondecode(aws_ecs_task_definition.this.container_definitions)[1].environment)
    )
    error_message = "The migration must receive DATABASE_URL as a secret reference and nothing in plaintext."
  }

  assert {
    condition = (
      !jsondecode(aws_ecs_task_definition.this.container_definitions)[0].essential &&
      jsondecode(aws_ecs_task_definition.this.container_definitions)[1].dependsOn == [{ containerName = "rds-ca", condition = "SUCCESS" }]
    )
    error_message = "The migration must wait for the database certificate bundle."
  }
}

run "api" {
  command = plan
  module {
    source = "../../modules/api"
  }
  variables {
    target_group_arns = { public = "arn:aws:elasticloadbalancing:eu-test-1:123456789012:targetgroup/api/0123456789abcdef" }
    extra_environment = {
      LOG_LEVEL           = "debug"
      NODE_ENV            = "development"
      CRYPTO_KEY_PROVIDER = "local"
      AWS_KMS_KEY_ARN     = "arn:aws:kms:eu-test-1:123456789012:key/11111111-1111-1111-1111-111111111111"
      AWS_REGION          = "us-west-2"
      S3_BUCKET           = "other-bucket"
    }
    settings = {
      web_origin                   = "https://app.example.com"
      api_public_origin            = "https://api.example.com"
      checkout_public_base_url     = "https://pay.example.com"
      payment_link_public_base_url = "https://pay.example.com/links"
      trusted_proxy_cidrs          = ["10.20.0.0/24", "10.20.1.0/24"]
      chat_url                     = "http://chat.atlas-dev.internal:8080"
      email_from                   = "Atlas <no-reply@example.com>"
    }
  }

  assert {
    condition = (
      local.environment["NODE_ENV"] == "production" && local.environment["LOG_LEVEL"] == "debug" &&
      local.environment["VERIFICATION_PROVIDER"] == "disabled" &&
      local.environment["API_TRUSTED_PROXIES"] == "10.20.0.0/24,10.20.1.0/24"
    )
    error_message = "Managed variables must win over extra ones, which must still pass through."
  }

  assert {
    condition = (
      [for entry in jsondecode(aws_ecs_task_definition.this.container_definitions)[1].environment : entry.value if entry.name == "S3_BUCKET"] == [var.files_bucket_name] &&
      !contains(keys(local.environment), "S3_TIMEOUT_MS")
    )
    error_message = "The API must use the managed file bucket and default to the storage client's timeout."
  }

  assert {
    condition     = [for entry in jsondecode(aws_ecs_task_definition.this.container_definitions)[1].environment : entry.value if entry.name == "EMAIL_FROM"] == ["Atlas <no-reply@example.com>"]
    error_message = "The API must receive the sender of the emails it schedules."
  }

  assert {
    condition = (
      local.environment["CRYPTO_KEY_PROVIDER"] == "aws-kms" &&
      local.environment["AWS_KMS_KEY_ARN"] == "arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000" &&
      local.environment["AWS_REGION"] == "eu-test-1"
    )
    error_message = "The API must encrypt with the environment's KMS key, whatever extra_environment says."
  }

  assert {
    condition     = length(setintersection(keys(local.environment), ["ENCRYPTION_KEY", "EVENT_BUS_TOPIC", "EVENT_QUEUE_URL"])) == 0
    error_message = "The API must not receive a local key or event settings it does not use."
  }

  assert {
    condition     = length(setintersection(keys(local.environment), ["INTELLIGENCE_SERVICE_URL", "VOVE_PUBLIC_KEY", "ACCOUNT_ONBOARDING_PROVIDER_CODE"])) == 0
    error_message = "Disabled features and the partner simulator must leave no variable behind."
  }

  assert {
    condition = toset(flatten([for statement in data.aws_iam_policy_document.runtime.statement : statement.actions])) == toset([
      "kms:Decrypt", "kms:Encrypt", "s3:GetObject", "s3:ListBucket", "s3:PutObject",
    ])
    error_message = "The API may only use the encryption key and sign file uploads and downloads."
  }

  assert {
    condition     = aws_ecs_service.this.deployment_circuit_breaker[0].rollback && !aws_ecs_service.this.network_configuration[0].assign_public_ip && length(aws_ecs_service.this.load_balancer) == 1
    error_message = "The API must run privately behind its load balancer and roll back failed deployments."
  }

  assert {
    condition     = aws_appautoscaling_target.this.min_capacity == 1 && aws_appautoscaling_target.this.max_capacity == 3
    error_message = "Autoscaling must use the configured limits."
  }
}

run "worker" {
  command = plan
  module {
    source = "../../modules/worker"
  }
  variables {
    secrets  = { RESEND_API_KEY = "arn:aws:secretsmanager:eu-test-1:123456789012:secret:resend" }
    settings = { web_origin = "https://app.example.com", chat_url = "http://chat.atlas-dev.internal:8080" }
    extra_environment = {
      EVENT_BUS_TOPIC = "arn:aws:sns:eu-test-1:123456789012:other"
      AWS_REGION      = "us-west-2"
      S3_BUCKET       = "other-bucket"
      S3_TIMEOUT_MS   = "15000"
    }
  }

  assert {
    condition     = !can(jsondecode(aws_ecs_task_definition.this.container_definitions)[1].portMappings) && length(aws_ecs_service.this.load_balancer) == 0
    error_message = "The worker must not listen on any port."
  }

  assert {
    condition = (
      [for entry in jsondecode(aws_ecs_task_definition.this.container_definitions)[1].environment : entry.value if entry.name == "S3_BUCKET"] == [var.files_bucket_name] &&
      local.environment["S3_TIMEOUT_MS"] == "15000"
    )
    error_message = "The worker must use the managed file bucket and accept a custom storage timeout."
  }

  assert {
    condition = (
      local.environment["CRYPTO_KEY_PROVIDER"] == "aws-kms" &&
      local.environment["AWS_KMS_KEY_ARN"] == "arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000" &&
      local.environment["EVENT_BUS_TOPIC"] == "arn:aws:sns:eu-test-1:123456789012:events" &&
      local.environment["AWS_REGION"] == "eu-test-1" && !contains(keys(local.environment), "EVENT_QUEUE_URL")
    )
    error_message = "The worker must encrypt with the KMS key and publish to the environment's topic only."
  }

  assert {
    condition = toset(flatten([for statement in data.aws_iam_policy_document.runtime.statement : statement.actions])) == toset([
      "kms:Decrypt", "kms:Encrypt", "s3:DeleteObject", "s3:GetObject", "s3:ListBucket", "sns:Publish",
    ])
    error_message = "The worker may only use the encryption key, read and delete files, and publish events."
  }

  assert {
    condition = alltrue([
      for statement in data.aws_iam_policy_document.runtime.statement :
      statement.resources == toset(lookup({
        EncryptAndDecryptFields = ["arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000"]
        ReadAndDeleteFiles      = ["arn:aws:s3:::files/*"]
        DetectMissingFiles      = ["arn:aws:s3:::files"]
        PublishEvents           = ["arn:aws:sns:eu-test-1:123456789012:events"]
      }, statement.sid, []))
    ])
    error_message = "The worker's permissions must stay limited to its own key, bucket and topic."
  }

  assert {
    condition = (
      jsondecode(aws_ecs_task_definition.this.container_definitions)[1].secrets == [{ name = "RESEND_API_KEY", valueFrom = "arn:aws:secretsmanager:eu-test-1:123456789012:secret:resend" }] &&
      !contains(keys(local.environment), "RESEND_API_KEY")
    )
    error_message = "The worker must receive the Resend key as a secret reference and never in plaintext."
  }
}

run "resend_key_in_plaintext_is_refused" {
  command = plan
  module {
    source = "../../modules/worker"
  }
  variables {
    settings          = { web_origin = "https://app.example.com", chat_url = "http://chat.atlas-dev.internal:8080" }
    extra_environment = { RESEND_API_KEY = "test" }
  }
  expect_failures = [var.extra_environment]
}

run "webhooks" {
  command = plan
  module {
    source = "../../modules/webhooks"
  }
  variables {
    extra_environment = { LOG_LEVEL = "debug", EVENT_QUEUE_URL = "https://sqs.eu-test-1.amazonaws.com/123456789012/other" }
  }

  assert {
    condition = sort(keys(local.environment)) == tolist([
      "AWS_KMS_KEY_ARN", "AWS_REGION", "CRYPTO_KEY_PROVIDER", "EVENT_QUEUE_URL", "LOG_LEVEL", "NODE_ENV", "PORT",
    ])
    error_message = "Webhooks must receive the KMS key and its queue, and no settings of other services."
  }

  assert {
    condition = (
      local.environment["CRYPTO_KEY_PROVIDER"] == "aws-kms" &&
      local.environment["AWS_KMS_KEY_ARN"] == "arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000" &&
      local.environment["EVENT_QUEUE_URL"] == "https://sqs.eu-test-1.amazonaws.com/123456789012/webhooks" &&
      local.environment["AWS_REGION"] == "eu-test-1"
    )
    error_message = "Webhooks must consume the environment's queue, whatever extra_environment says."
  }

  assert {
    condition = alltrue([
      for statement in data.aws_iam_policy_document.runtime.statement :
      statement.resources == toset(startswith(statement.sid, "Consume") ? ["arn:aws:sqs:eu-test-1:123456789012:webhooks"] : ["arn:aws:kms:eu-test-1:123456789012:key/00000000-0000-0000-0000-000000000000"])
    ])
    error_message = "Webhooks may only consume its own queue and use the application key."
  }

  assert {
    condition = toset(flatten([for statement in data.aws_iam_policy_document.runtime.statement : statement.actions])) == toset([
      "kms:Decrypt", "sqs:ChangeMessageVisibility", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:ReceiveMessage",
    ])
    error_message = "Webhooks may only consume its queue and decrypt."
  }

  assert {
    condition     = length(aws_ecs_service.this.load_balancer) == 0 && length(aws_ecs_service.this.service_registries) == 0
    error_message = "Webhooks must be unreachable."
  }
}

run "chat" {
  command = plan
  module {
    source = "../../modules/chat"
  }
  variables {
    secrets = {}
    settings = {
      api_url              = "https://api.internal.example.com"
      language_model_url   = "https://gemma.internal.example.com/v1"
      language_model_name  = "google/gemma-4-E4B-it"
      speech_model_url     = "https://whisper.internal.example.com/v1"
      speech_model_name    = "large-v3"
      voice_websocket_url  = "wss://voice.example.com/voice/stream"
      voice_origins        = ["https://app.example.com"]
      turn_timeout_seconds = 100
    }
  }

  assert {
    condition     = aws_ecs_service.this.desired_count == 1 && aws_ecs_service.this.deployment_maximum_percent == 100
    error_message = "Two chat tasks must never run together: voice grants live in process memory."
  }

  assert {
    condition     = local.environment["VOICE_ALLOWED_ORIGINS"] == "[\"https://app.example.com\"]"
    error_message = "Voice origins must be a JSON array."
  }
}

run "chat_over_plain_http_is_refused" {
  command = plan
  module {
    source = "../../modules/chat"
  }
  variables {
    settings = {
      api_url              = "http://api.internal.example.com"
      language_model_url   = "https://gemma.internal.example.com/v1"
      language_model_name  = "google/gemma-4-E4B-it"
      speech_model_url     = "https://whisper.internal.example.com/v1"
      speech_model_name    = "large-v3"
      voice_websocket_url  = "wss://voice.example.com/voice/stream"
      voice_origins        = ["https://app.example.com"]
      turn_timeout_seconds = 100
    }
  }
  expect_failures = [var.settings]
}

run "documents" {
  command = plan
  module {
    source = "../../modules/documents"
  }
  variables {
    secrets  = {}
    settings = { language_model_url = "http://gemma.atlas-dev.internal:8000/v1", language_model_name = "google/gemma-4-E4B-it" }
  }

  assert {
    condition     = sort(keys(local.environment)) == tolist(["VLLM_BASE_URL", "VLLM_MODEL"]) && length(aws_ecs_service.this.load_balancer) == 0
    error_message = "Documents must stay private and omit unused embedding variables."
  }
}

run "secret_in_plaintext_is_refused" {
  command = plan
  module {
    source = "../../modules/webhooks"
  }
  variables {
    extra_environment = { VOVE_API_KEY = "test" }
  }
  expect_failures = [var.extra_environment]
}

run "image_tag_is_refused" {
  command = plan
  module {
    source = "../../modules/webhooks"
  }
  variables {
    image = "123456789012.dkr.ecr.eu-test-1.amazonaws.com/test:latest"
  }
  expect_failures = [var.image]
}

run "impossible_fargate_size_is_refused" {
  command = plan
  module {
    source = "../../modules/webhooks"
  }
  variables {
    compute = { cpu = 256, memory = 4096, architecture = "X86_64" }
  }
  expect_failures = [var.compute]
}
