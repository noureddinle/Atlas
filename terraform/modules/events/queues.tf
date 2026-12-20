locals {
  # The longest SQS allows, leaving time to investigate.
  dead_letter_retention_seconds = 14 * 86400
}

resource "aws_sqs_queue" "webhooks" {
  name                       = "${var.name_prefix}-webhook-events"
  visibility_timeout_seconds = var.webhook_queue.visibility_timeout_seconds
  message_retention_seconds  = var.webhook_queue.message_retention_days * 86400
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.webhooks_dead_letter.arn
    maxReceiveCount     = var.webhook_queue.max_receive_count
  })
}

# Messages the webhooks service received but repeatedly failed to process.
resource "aws_sqs_queue" "webhooks_dead_letter" {
  name                      = "${var.name_prefix}-webhook-events-failed"
  message_retention_seconds = local.dead_letter_retention_seconds
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue_redrive_allow_policy" "webhooks_dead_letter" {
  queue_url = aws_sqs_queue.webhooks_dead_letter.id
  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.webhooks.arn]
  })
}

# Messages SNS could not hand to the webhook queue at all. Kept apart from processing failures:
# the cause is an infrastructure or permission error, not a message the service rejected.
resource "aws_sqs_queue" "undelivered" {
  name                      = "${var.name_prefix}-events-undelivered"
  message_retention_seconds = local.dead_letter_retention_seconds
  sqs_managed_sse_enabled   = true
}

data "aws_iam_policy_document" "queue" {
  for_each = {
    webhooks             = aws_sqs_queue.webhooks.arn
    webhooks_dead_letter = aws_sqs_queue.webhooks_dead_letter.arn
    undelivered          = aws_sqs_queue.undelivered.arn
  }

  # The exact topic ARN also pins the AWS account. SQS itself moves messages to the dead-letter
  # queue, so that queue accepts no SNS traffic.
  dynamic "statement" {
    for_each = each.key == "webhooks_dead_letter" ? [] : [aws_sns_topic.events.arn]

    content {
      sid       = "AllowEventsTopic"
      actions   = ["sqs:SendMessage"]
      resources = [each.value]

      principals {
        type        = "Service"
        identifiers = ["sns.amazonaws.com"]
      }

      condition {
        test     = "ArnEquals"
        variable = "aws:SourceArn"
        values   = [statement.value]
      }
    }
  }

  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["sqs:*"]
    resources = [each.value]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_sqs_queue_policy" "webhooks" {
  queue_url = aws_sqs_queue.webhooks.id
  policy    = data.aws_iam_policy_document.queue["webhooks"].json
}

resource "aws_sqs_queue_policy" "webhooks_dead_letter" {
  queue_url = aws_sqs_queue.webhooks_dead_letter.id
  policy    = data.aws_iam_policy_document.queue["webhooks_dead_letter"].json
}

resource "aws_sqs_queue_policy" "undelivered" {
  queue_url = aws_sqs_queue.undelivered.id
  policy    = data.aws_iam_policy_document.queue["undelivered"].json
}
