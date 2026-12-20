resource "aws_sns_topic_subscription" "webhooks" {
  topic_arn = aws_sns_topic.events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.webhooks.arn

  # Delivers the published body and attributes unchanged, without the SNS envelope.
  raw_message_delivery = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.undelivered.arn
  })

  # SNS drops messages sent before the queues accept them.
  depends_on = [aws_sqs_queue_policy.webhooks, aws_sqs_queue_policy.undelivered]
}
