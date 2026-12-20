locals {
  database_alarms = var.database == null ? {} : {
    storage = {
      description = "The database is running out of storage."
      metric      = "FreeStorageSpace"
      statistic   = "Minimum"
      comparison  = "LessThanThreshold"
      threshold   = var.thresholds.database_free_gb * 1024 * 1024 * 1024
    }
    connections = {
      description = "The database is approaching its connection limit."
      metric      = "DatabaseConnections"
      statistic   = "Maximum"
      comparison  = "GreaterThanThreshold"
      threshold   = var.thresholds.database_connections
    }
    cpu = {
      description = "The database is running out of CPU."
      metric      = "CPUUtilization"
      statistic   = "Average"
      comparison  = "GreaterThanThreshold"
      threshold   = var.thresholds.database_cpu_percent
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "database" {
  for_each = local.database_alarms

  alarm_name          = "${var.name_prefix}-database-${each.key}"
  alarm_description   = each.value.description
  namespace           = "AWS/RDS"
  metric_name         = each.value.metric
  dimensions          = { DBInstanceIdentifier = var.database.identifier }
  statistic           = each.value.statistic
  period              = 300
  evaluation_periods  = 3
  comparison_operator = each.value.comparison
  threshold           = each.value.threshold
  treat_missing_data  = "missing"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

resource "aws_db_event_subscription" "database" {
  count = var.database == null ? 0 : 1

  name             = "${var.name_prefix}-database"
  sns_topic        = aws_sns_topic.alerts.arn
  source_type      = "db-instance"
  source_ids       = [var.database.identifier]
  event_categories = ["availability", "failover", "failure", "low storage", "maintenance", "recovery"]

  depends_on = [aws_sns_topic_policy.alerts]
}

# The cache rejects writes when it is full, which blocks rate-limited requests and live streams.
resource "aws_cloudwatch_metric_alarm" "redis_memory" {
  for_each = toset(var.redis == null ? [] : var.redis.node_ids)

  alarm_name          = "${var.name_prefix}-${each.key}-memory"
  alarm_description   = "Cache node ${each.key} is filling up and will reject writes when full."
  namespace           = "AWS/ElastiCache"
  metric_name         = "DatabaseMemoryUsagePercentage"
  dimensions          = { CacheClusterId = each.key }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.thresholds.redis_memory_percent
  treat_missing_data  = "missing"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}
