# Each workload has two roles. ECS uses the execution role to start the task: pull the image,
# read injected secrets and write logs. The application uses the task role for its own AWS calls.
data "aws_iam_policy_document" "ecs_trust" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }

    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:ecs:${var.aws_region}:${var.aws_account_id}:*"]
    }
  }
}

resource "aws_iam_role" "task" {
  for_each = var.workloads

  name               = "${var.name_prefix}-${each.key}-task"
  description        = "AWS permissions of the ${each.key} application code"
  assume_role_policy = data.aws_iam_policy_document.ecs_trust.json

  tags = { Service = each.key }
}

resource "aws_iam_role" "execution" {
  for_each = var.workloads

  name               = "${var.name_prefix}-${each.key}-execution"
  description        = "Lets ECS start the ${each.key} task"
  assume_role_policy = data.aws_iam_policy_document.ecs_trust.json

  tags = { Service = each.key }
}
