locals {
  github_issuer = "token.actions.githubusercontent.com"

  github_provider_arn = var.github_actions == null ? null : coalesce(
    var.github_actions.oidc_provider_arn,
    one(aws_iam_openid_connect_provider.github[*].arn),
  )

  # role => exact `sub` claims allowed to assume it
  github_roles = var.github_actions == null ? {} : merge(
    {
      image-publish = [
        for branch in var.github_actions.publish_branches :
        "repo:${var.github_actions.subject_repository}:ref:refs/heads/${branch}"
      ]
      release = ["repo:${var.github_actions.subject_repository}:environment:${var.github_actions.release_environment}"]
    },
    var.github_actions.infrastructure == null ? {} : {
      infrastructure = ["repo:${var.github_actions.subject_repository}:environment:${var.github_actions.infrastructure.environment}"]
    },
  )
}

# An account can hold only one provider per issuer, so an existing one is reused when supplied.
resource "aws_iam_openid_connect_provider" "github" {
  count = var.github_actions != null && try(var.github_actions.oidc_provider_arn, null) == null ? 1 : 0

  url            = "https://${local.github_issuer}"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_trust" {
  for_each = local.github_roles

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.github_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_issuer}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_issuer}:sub"
      values   = each.value
    }
  }
}

resource "aws_iam_role" "github" {
  for_each = local.github_roles

  name                 = "${var.name_prefix}-github-${each.key}"
  description          = "GitHub Actions ${each.key} workflow"
  assume_role_policy   = data.aws_iam_policy_document.github_trust[each.key].json
  max_session_duration = 3600
}

# Pushes images. Cannot deploy them.
data "aws_iam_policy_document" "image_publish" {
  statement {
    sid = "PushImages"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [for workload in values(var.workloads) : workload.repository_arn]
  }

  # Account-wide action: no resource restriction exists.
  statement {
    sid       = "AuthenticateToRegistry"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "image_publish" {
  count = var.github_actions == null ? 0 : 1

  name   = "push-images"
  role   = aws_iam_role.github["image-publish"].id
  policy = data.aws_iam_policy_document.image_publish.json
}

# Runs the migration task and restarts or observes services. Image digests are changed through
# Terraform, so this role cannot register task definitions or push images.
locals {
  ecs_arn = "arn:aws:ecs:${var.aws_region}:${var.aws_account_id}"
}

data "aws_iam_policy_document" "release" {
  statement {
    sid       = "RunMigrations"
    actions   = ["ecs:RunTask"]
    resources = ["${local.ecs_arn}:task-definition/${var.name_prefix}-migrations:*"]

    condition {
      test     = "ArnEquals"
      variable = "ecs:cluster"
      values   = ["${local.ecs_arn}:cluster/${var.name_prefix}"]
    }
  }

  statement {
    sid     = "PassMigrationRoles"
    actions = ["iam:PassRole"]
    resources = [
      aws_iam_role.task["migrations"].arn,
      aws_iam_role.execution["migrations"].arn,
    ]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  statement {
    sid       = "ObserveTasks"
    actions   = ["ecs:DescribeTasks"]
    resources = ["${local.ecs_arn}:task/${var.name_prefix}/*"]
  }

  statement {
    sid       = "RestartServices"
    actions   = ["ecs:DescribeServices", "ecs:UpdateService"]
    resources = ["${local.ecs_arn}:service/${var.name_prefix}/*"]
  }

  statement {
    sid     = "ReadMigrationLogs"
    actions = ["logs:GetLogEvents", "logs:FilterLogEvents"]
    resources = [
      "arn:aws:logs:${var.aws_region}:${var.aws_account_id}:log-group:${var.workloads["migrations"].log_group_name}:*",
    ]
  }
}

resource "aws_iam_role_policy" "release" {
  count = var.github_actions == null ? 0 : 1

  name   = "release"
  role   = aws_iam_role.github["release"].id
  policy = data.aws_iam_policy_document.release.json
}

resource "aws_iam_role_policy_attachment" "infrastructure" {
  for_each = try(var.github_actions.infrastructure.policy_arns, toset([]))

  role       = aws_iam_role.github["infrastructure"].name
  policy_arn = each.value
}
