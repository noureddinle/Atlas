output "alerts_topic_arn" {
  description = "Topic that receives every alert. Subscribe chat or paging integrations to it."
  value       = aws_sns_topic.alerts.arn
}
