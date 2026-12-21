# Database, cache, file storage, secrets and event delivery.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

run "database" {
  command = plan
  module {
    source = "../../modules/database"
  }
  variables {
    name_prefix               = "atlas-dev"
    aws_region                = "eu-test-1"
    network                   = { vpc_id = "vpc-test", subnet_ids = ["subnet-a", "subnet-b"] }
    client_security_group_ids = { api = "sg-api", worker = "sg-worker" }
    instance_class            = "db.t4g.small"
    storage                   = { allocated_gb = 20, maximum_gb = 100 }
    multi_az                  = false
    backup_retention_days     = 7
    deletion_protection       = true
    apply_immediately         = false
  }

  assert {
    condition = (
      !aws_db_instance.this.publicly_accessible && aws_db_instance.this.storage_encrypted &&
      aws_db_instance.this.deletion_protection && !aws_db_instance.this.skip_final_snapshot &&
      aws_db_instance.this.engine == "postgres" && startswith(aws_db_instance.this.engine_version, "16")
    )
    error_message = "PostgreSQL 16 must be private, encrypted and protected from deletion."
  }

  assert {
    condition     = aws_db_instance.this.manage_master_user_password && aws_db_instance.this.password == null
    error_message = "RDS must manage the administrator password."
  }

  assert {
    condition     = contains([for parameter in aws_db_parameter_group.this.parameter : "${parameter.name}=${parameter.value}"], "rds.force_ssl=1")
    error_message = "The server must refuse unencrypted connections."
  }

  assert {
    condition     = sort(keys(aws_vpc_security_group_ingress_rule.client)) == tolist(["api", "worker"]) && alltrue([for rule in values(aws_vpc_security_group_ingress_rule.client) : rule.cidr_ipv4 == null])
    error_message = "Only the named client groups may connect."
  }
}

run "cache" {
  command = plan
  module {
    source = "../../modules/redis"
  }
  variables {
    name_prefix               = "atlas-dev"
    network                   = { vpc_id = "vpc-test", subnet_ids = ["subnet-a", "subnet-b"] }
    client_security_group_ids = { api = "sg-api" }
    node_type                 = "cache.t4g.micro"
    node_count                = 1
    snapshot_retention_days   = 0
    auth_token                = "test-only-token-0123456789"
    auth_token_version        = 1
  }

  assert {
    condition = (
      aws_elasticache_replication_group.this.engine == "valkey" &&
      aws_elasticache_replication_group.this.transit_encryption_mode == "required" &&
      aws_elasticache_replication_group.this.at_rest_encryption_enabled == "true" &&
      aws_elasticache_replication_group.this.cluster_mode == "disabled"
    )
    error_message = "The cache must be a non-clustered Valkey group encrypted at rest and in transit."
  }

  assert {
    condition     = aws_elasticache_replication_group.this.auth_token == null && aws_elasticache_replication_group.this.auth_token_wo_version == 1
    error_message = "The AUTH token must use the write-only argument, which is never stored."
  }

  assert {
    condition     = one(aws_elasticache_parameter_group.this.parameter).value == "noeviction" && aws_elasticache_parameter_group.this.family == "valkey8"
    error_message = "The cache must never evict keys silently."
  }
}

run "short_cache_token_is_refused" {
  command = plan
  module {
    source = "../../modules/redis"
  }
  variables {
    name_prefix               = "atlas-dev"
    network                   = { vpc_id = "vpc-test", subnet_ids = ["subnet-a", "subnet-b"] }
    client_security_group_ids = {}
    node_type                 = "cache.t4g.micro"
    node_count                = 1
    snapshot_retention_days   = 0
    auth_token                = "too-short"
    auth_token_version        = 1
  }
  expect_failures = [var.auth_token]
}

run "file_storage" {
  command = plan
  module {
    source = "../../modules/storage"
  }
  variables {
    bucket_name          = "atlas-dev-files-123456789012"
    cors_allowed_origins = ["https://app.example.com"]
  }

  assert {
    condition = (
      aws_s3_bucket_public_access_block.files.block_public_acls && aws_s3_bucket_public_access_block.files.block_public_policy &&
      aws_s3_bucket_public_access_block.files.ignore_public_acls && aws_s3_bucket_public_access_block.files.restrict_public_buckets &&
      !aws_s3_bucket.files.force_destroy
    )
    error_message = "The file bucket must be private and impossible to delete while it holds files."
  }

  assert {
    condition     = alltrue([for rule in aws_s3_bucket_lifecycle_configuration.files.rule : length(rule.expiration) == 0])
    error_message = "No bucket rule may delete stored files."
  }

  assert {
    condition = (
      one(aws_s3_bucket_cors_configuration.files[0].cors_rule).allowed_origins == toset(["https://app.example.com"]) &&
      one(aws_s3_bucket_cors_configuration.files[0].cors_rule).allowed_methods == toset(["GET", "PUT"]) &&
      toset(one(aws_s3_bucket_cors_configuration.files[0].cors_rule).allowed_headers) == toset(["content-type", "if-none-match"])
    )
    error_message = "Browser access must be limited to the web origin and presigned reads and writes."
  }
}

run "wildcard_origin_is_refused" {
  command = plan
  module {
    source = "../../modules/storage"
  }
  variables {
    bucket_name          = "atlas-dev-files-123456789012"
    cors_allowed_origins = ["*"]
  }
  expect_failures = [var.cors_allowed_origins]
}

run "secrets" {
  command = plan
  module {
    source = "../../modules/secrets"
  }
  variables {
    name_prefix          = "atlas-dev"
    execution_role_names = { api = "api-execution", worker = "worker-execution", chat = "chat-execution" }
    secrets = {
      api-database-url = { description = "test", readers = ["api"] }
      redis-url        = { description = "test", readers = ["api", "worker"] }
      redis-auth-token = { description = "test", readers = [] }
    }
  }

  assert {
    condition     = sort(keys(aws_iam_role_policy.read)) == tolist(["api", "worker"]) && aws_iam_role_policy.read["worker"].role == "worker-execution"
    error_message = "Only declared readers may read secrets."
  }

  assert {
    condition     = local.readable_secrets["api"] == tolist(["api-database-url", "redis-url"]) && local.readable_secrets["worker"] == tolist(["redis-url"])
    error_message = "Each reader must be limited to its own secrets."
  }
}

run "events" {
  command = plan
  module {
    source = "../../modules/events"
  }
  variables {
    name_prefix    = "atlas-dev"
    aws_account_id = "123456789012"
    webhook_queue  = { visibility_timeout_seconds = 60, message_retention_days = 4, max_receive_count = 10 }
  }

  override_resource {
    target          = aws_sqs_queue.webhooks
    override_during = plan
    values          = { arn = "arn:aws:sqs:eu-test-1:123456789012:webhooks" }
  }
  override_resource {
    target          = aws_sqs_queue.webhooks_dead_letter
    override_during = plan
    values          = { arn = "arn:aws:sqs:eu-test-1:123456789012:failed" }
  }
  override_resource {
    target          = aws_sqs_queue.undelivered
    override_during = plan
    values          = { arn = "arn:aws:sqs:eu-test-1:123456789012:undelivered" }
  }

  assert {
    condition = (
      aws_sns_topic_subscription.webhooks.protocol == "sqs" && aws_sns_topic_subscription.webhooks.raw_message_delivery &&
      aws_sns_topic_subscription.webhooks.endpoint == "arn:aws:sqs:eu-test-1:123456789012:webhooks"
    )
    error_message = "The topic must deliver unchanged messages to the webhook queue."
  }

  assert {
    condition = (
      jsondecode(aws_sqs_queue.webhooks.redrive_policy).deadLetterTargetArn == "arn:aws:sqs:eu-test-1:123456789012:failed" &&
      jsondecode(aws_sns_topic_subscription.webhooks.redrive_policy).deadLetterTargetArn == "arn:aws:sqs:eu-test-1:123456789012:undelivered"
    )
    error_message = "Processing failures and delivery failures must use different queues."
  }

  assert {
    condition = (
      one(data.aws_iam_policy_document.queue["webhooks"].statement[0].principals).identifiers == toset(["sns.amazonaws.com"]) &&
      one(data.aws_iam_policy_document.queue["webhooks"].statement[0].condition).values == tolist(["arn:aws:sns:eu-test-1:123456789012:mock"]) &&
      length([for statement in data.aws_iam_policy_document.queue["webhooks_dead_letter"].statement : statement if statement.effect != "Deny"]) == 0
    )
    error_message = "Only the events topic may send to the queues, and nothing may write to the processing dead-letter queue directly."
  }
}
