# Replaces the AWS-managed AmazonECSTaskExecutionRolePolicy, which covers every repository and
# log group of the account.
data "aws_iam_policy_document" "execution" {
  for_each = var.workloads

  statement {
    sid       = "PullImage"
    actions   = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
    resources = [each.value.repository_arn]
  }

  # ECR authorization tokens are account-wide: this action supports no resource restriction.
  statement {
    sid       = "AuthenticateToRegistry"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid     = "WriteLogs"
    actions = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = [
      "arn:aws:logs:${var.aws_region}:${var.aws_account_id}:log-group:${each.value.log_group_name}:*",
    ]
  }
}

resource "aws_iam_role_policy" "execution" {
  for_each = var.workloads

  name   = "start-task"
  role   = aws_iam_role.execution[each.key].id
  policy = data.aws_iam_policy_document.execution[each.key].json
}
