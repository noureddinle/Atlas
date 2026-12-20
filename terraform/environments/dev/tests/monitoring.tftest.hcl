# Alarms exist only for enabled resources.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name_prefix    = "atlas-dev"
  aws_account_id = "123456789012"
  aws_region     = "eu-test-1"
  cluster        = { arn = "arn:aws:ecs:eu-test-1:123456789012:cluster/atlas-dev", name = "atlas-dev" }
  alert_emails   = []
  services       = {}
  load_balancers = {}
}

run "nothing_enabled" {
  command = plan
  module {
    source = "../../modules/monitoring"
  }

  assert {
    condition = (
      length(aws_cloudwatch_metric_alarm.service_cpu) + length(aws_cloudwatch_metric_alarm.service_memory) +
      length(aws_cloudwatch_metric_alarm.service_tasks) + length(aws_cloudwatch_metric_alarm.load_balancer_5xx) +
      length(aws_cloudwatch_metric_alarm.target_5xx) + length(aws_cloudwatch_metric_alarm.unhealthy_targets) +
      length(aws_cloudwatch_metric_alarm.database) + length(aws_cloudwatch_metric_alarm.redis_memory) +
      length(aws_cloudwatch_metric_alarm.queue) + length(aws_db_event_subscription.database)
    ) == 0
    error_message = "Disabled resources must have no alarm."
  }
}

run "everything_enabled" {
  command = plan
  module {
    source = "../../modules/monitoring"
  }
  variables {
    services       = { api = { service_name = "atlas-dev-api", minimum_tasks = 2 } }
    load_balancers = { public = { load_balancer = "app/public/1", target_groups = { api = "targetgroup/api/1" } } }
    database       = { identifier = "atlas-dev-postgres" }
    redis          = { node_ids = ["atlas-dev-redis-001"] }
    queues         = { webhooks = "events", failed = "failed", undelivered = "undelivered" }
    thresholds     = { database_free_gb = 8, database_connections = null }
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.service_tasks["api"].threshold == 2 && aws_cloudwatch_metric_alarm.service_tasks["api"].treat_missing_data == "breaching"
    error_message = "A service with no running task must raise an alarm."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.service_cpu["api"].dimensions.ServiceName == "atlas-dev-api"
    error_message = "Alarms must watch the real ECS service name."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.database["storage"].threshold == 8 * 1024 * 1024 * 1024 && aws_cloudwatch_metric_alarm.database["connections"].threshold == 120
    error_message = "Set thresholds must apply and unset ones must keep their defaults."
  }

  assert {
    condition     = sort(keys(aws_cloudwatch_metric_alarm.queue)) == tolist(["event-delay", "events-failed", "events-undelivered"]) && contains(keys(aws_cloudwatch_metric_alarm.unhealthy_targets), "public-api")
    error_message = "Queues and target groups must be watched."
  }
}
