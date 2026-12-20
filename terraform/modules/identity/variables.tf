variable "name_prefix" {
  description = "Prefix of every role name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_account_id" {
  description = "AWS account that owns the roles."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region the workloads run in."
  type        = string
  nullable    = false
}

variable "workloads" {
  description = "Workloads that run on ECS, with the one image repository and the one log group each of them uses."
  type = map(object({
    repository_arn = string
    log_group_name = string
  }))
  nullable = false

  validation {
    condition     = contains(keys(var.workloads), "migrations")
    error_message = "workloads must include migrations, which the GitHub release role runs."
  }
}

variable "github_actions" {
  description = <<-EOT
    GitHub Actions access through OIDC. Null creates no GitHub role.
    subject_repository is the repository part of the token's `sub` claim: OWNER/REPO, or
    OWNER@OWNER_ID/REPO@REPO_ID for repositories that use immutable subject claims.
    infrastructure is only created when the operator supplies its policies, because any role able
    to apply this configuration can create IAM roles and is therefore close to an administrator.
  EOT
  type = object({
    subject_repository  = string
    oidc_provider_arn   = optional(string)
    publish_branches    = optional(set(string), ["main"])
    release_environment = string
    infrastructure = optional(object({
      environment = string
      policy_arns = set(string)
    }))
  })
  default = null

  validation {
    condition = var.github_actions == null || can(regex(
      "^[A-Za-z0-9-]+(@[0-9]+)?/[A-Za-z0-9._-]+(@[0-9]+)?$",
      var.github_actions.subject_repository,
    ))
    error_message = "subject_repository must be OWNER/REPO or OWNER@OWNER_ID/REPO@REPO_ID, without wildcards."
  }

  validation {
    condition = try(var.github_actions.oidc_provider_arn, null) == null || can(regex(
      "^arn:aws:iam::[0-9]{12}:oidc-provider/token\\.actions\\.githubusercontent\\.com$",
      var.github_actions.oidc_provider_arn,
    ))
    error_message = "oidc_provider_arn must be the ARN of the account's token.actions.githubusercontent.com provider."
  }

  validation {
    condition = var.github_actions == null || alltrue([
      for name in concat(
        tolist(try(var.github_actions.publish_branches, [])),
        compact([try(var.github_actions.release_environment, null), try(var.github_actions.infrastructure.environment, null)]),
      ) : can(regex("^[A-Za-z0-9._/-]+$", name))
    ])
    error_message = "Branch and environment names must be exact: wildcards are not allowed."
  }

  validation {
    condition     = try(var.github_actions.infrastructure, null) == null || length(try(var.github_actions.infrastructure.policy_arns, [])) > 0
    error_message = "github_actions.infrastructure requires at least one policy ARN."
  }
}
