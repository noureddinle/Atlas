output "topic_arn" {
  description = "Topic the worker publishes domain events to."
  value       = aws_sns_topic.events.arn
}

output "webhook_queue" {
  description = "Queue the webhooks service consumes."
  value = {
    arn = aws_sqs_queue.webhooks.arn
    url = aws_sqs_queue.webhooks.url
  }
}

output "queue_names" {
  description = "Queue names by purpose, used by alarms."
  value = {
    webhooks    = aws_sqs_queue.webhooks.name
    failed      = aws_sqs_queue.webhooks_dead_letter.name
    undelivered = aws_sqs_queue.undelivered.name
  }
}
