# Failures that appear as events rather than metrics.
locals {
  event_alerts = {
    deployment-failed = {
      description = "An ECS deployment failed and was rolled back"
      pattern = {
        source      = ["aws.ecs"]
        detail-type = ["ECS Deployment State Change"]
        resources   = [{ prefix = "arn:aws:ecs:${var.aws_region}:${var.aws_account_id}:service/${var.cluster.name}/" }]
        detail      = { eventName = ["SERVICE_DEPLOYMENT_FAILED"] }
      }
      fields  = { subject = "$.resources[0]", reason = "$.detail.reason" }
      message = "\"Deployment failed: <subject>. <reason>\""
    }
    migration-failed = {
      description = "A database migration task exited with an error"
      pattern = {
        source      = ["aws.ecs"]
        detail-type = ["ECS Task State Change"]
        detail = {
          clusterArn = [var.cluster.arn]
          group      = ["family:${var.name_prefix}-migrations"]
          lastStatus = ["STOPPED"]
          containers = { exitCode = [{ anything-but = [0] }] }
        }
      }
      fields  = { subject = "$.detail.taskArn", reason = "$.detail.stoppedReason" }
      message = "\"Database migration failed: <subject>. <reason>\""
    }
  }
}

resource "aws_cloudwatch_event_rule" "this" {
  for_each = local.event_alerts

  name          = "${var.name_prefix}-${each.key}"
  description   = each.value.description
  event_pattern = jsonencode(each.value.pattern)
}

resource "aws_cloudwatch_event_target" "this" {
  for_each = local.event_alerts

  rule = aws_cloudwatch_event_rule.this[each.key].name
  arn  = aws_sns_topic.alerts.arn

  # Forward two fields instead of the whole event.
  input_transformer {
    input_paths    = each.value.fields
    input_template = each.value.message
  }

  depends_on = [aws_sns_topic_policy.alerts]
}
