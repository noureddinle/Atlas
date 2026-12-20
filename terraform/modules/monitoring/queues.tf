locals {
  queue_alarms = var.queues == null ? {} : {
    event-delay = {
      description = "The webhooks service is not keeping up with domain events."
      queue       = var.queues.webhooks
      metric      = "ApproximateAgeOfOldestMessage"
      threshold   = var.thresholds.oldest_event_seconds
    }
    events-failed = {
      description = "Events failed processing repeatedly and wait in the dead-letter queue."
      queue       = var.queues.failed
      metric      = "ApproximateNumberOfMessagesVisible"
      threshold   = 0
    }
    events-undelivered = {
      description = "SNS could not deliver events to the webhook queue."
      queue       = var.queues.undelivered
      metric      = "ApproximateNumberOfMessagesVisible"
      threshold   = 0
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "queue" {
  for_each = local.queue_alarms

  alarm_name          = "${var.name_prefix}-${each.key}"
  alarm_description   = each.value.description
  namespace           = "AWS/SQS"
  metric_name         = each.value.metric
  dimensions          = { QueueName = each.value.queue }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = each.value.threshold
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}
