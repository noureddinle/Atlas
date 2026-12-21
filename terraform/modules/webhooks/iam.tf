data "aws_iam_policy_document" "runtime" {
  statement {
    sid = "ConsumeEvents"
    actions = [
      "sqs:ChangeMessageVisibility",
      "sqs:DeleteMessage",
      "sqs:GetQueueAttributes",
      "sqs:ReceiveMessage",
    ]
    resources = [var.events_queue.arn]
  }

  # Read-only use of the key: this service never encrypts.
  statement {
    sid       = "DecryptSigningSecrets"
    actions   = ["kms:Decrypt"]
    resources = [var.kms_key_arn]
  }
}

resource "aws_iam_role_policy" "runtime" {
  name   = "runtime"
  role   = var.roles.task_name
  policy = data.aws_iam_policy_document.runtime.json
}
