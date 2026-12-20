# Role separation, least privilege and GitHub trust.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name_prefix    = "atlas-dev"
  aws_account_id = "123456789012"
  aws_region     = "eu-test-1"
  workloads = {
    api        = { repository_arn = "arn:aws:ecr:eu-test-1:123456789012:repository/atlas-dev-api", log_group_name = "/atlas-dev/api" }
    migrations = { repository_arn = "arn:aws:ecr:eu-test-1:123456789012:repository/atlas-dev-migrations", log_group_name = "/atlas-dev/migrations" }
  }
}

run "separate_roles" {
  command = plan
  module {
    source = "../../modules/identity"
  }

  assert {
    condition = sort(concat(values(aws_iam_role.task)[*].name, values(aws_iam_role.execution)[*].name)) == tolist([
      "atlas-dev-api-execution", "atlas-dev-api-task", "atlas-dev-migrations-execution", "atlas-dev-migrations-task",
    ])
    error_message = "Every workload needs its own task role and execution role."
  }

  assert {
    condition     = one(data.aws_iam_policy_document.ecs_trust.statement[0].principals).identifiers == toset(["ecs-tasks.amazonaws.com"]) && length(data.aws_iam_policy_document.ecs_trust.statement[0].condition) == 2
    error_message = "Only ECS tasks of this account may assume workload roles."
  }

  assert {
    condition = (
      data.aws_iam_policy_document.execution["api"].statement[0].resources == toset(["arn:aws:ecr:eu-test-1:123456789012:repository/atlas-dev-api"]) &&
      data.aws_iam_policy_document.execution["api"].statement[2].resources == toset(["arn:aws:logs:eu-test-1:123456789012:log-group:/atlas-dev/api:*"])
    )
    error_message = "An execution role must reach only its own repository and log group."
  }

  assert {
    condition = alltrue(flatten([
      for document in values(data.aws_iam_policy_document.execution) : [
        for statement in document.statement : !contains(statement.resources, "*") || statement.actions == toset(["ecr:GetAuthorizationToken"])
      ]
    ]))
    error_message = "ecr:GetAuthorizationToken is the only action allowed on every resource."
  }

  assert {
    condition     = length(aws_iam_role.github) == 0 && length(aws_iam_openid_connect_provider.github) == 0
    error_message = "GitHub must have no access by default."
  }
}

run "github_trust" {
  command = plan
  module {
    source = "../../modules/identity"
  }
  variables {
    github_actions = { subject_repository = "example-owner@1/example-repository@2", release_environment = "dev" }
  }

  assert {
    condition     = sort(keys(aws_iam_role.github)) == tolist(["image-publish", "release"])
    error_message = "The infrastructure role requires operator-supplied policies."
  }

  assert {
    condition = contains(flatten([
      for condition in data.aws_iam_policy_document.github_trust["image-publish"].statement[0].condition : condition.values
    ]), "repo:example-owner@1/example-repository@2:ref:refs/heads/main")
    error_message = "Publishing must be restricted to one repository and the main branch."
  }

  assert {
    condition = contains(flatten([
      for condition in data.aws_iam_policy_document.github_trust["release"].statement[0].condition : condition.values
    ]), "repo:example-owner@1/example-repository@2:environment:dev")
    error_message = "Releases must be restricted to one GitHub environment."
  }

  assert {
    condition = alltrue(flatten([
      for document in values(data.aws_iam_policy_document.github_trust) : [
        for condition in document.statement[0].condition : condition.test == "StringEquals"
      ]
    ]))
    error_message = "GitHub trust must use exact matches."
  }

  assert {
    condition = !anytrue(flatten([
      for statement in data.aws_iam_policy_document.image_publish.statement : [for action in statement.actions : startswith(action, "ecs:") || startswith(action, "iam:")]
    ]))
    error_message = "The publishing role must not be able to deploy."
  }
}

run "existing_github_provider" {
  command = plan
  module {
    source = "../../modules/identity"
  }
  variables {
    github_actions = {
      subject_repository  = "example-owner/example-repository"
      release_environment = "dev"
      oidc_provider_arn   = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    }
  }

  assert {
    condition     = length(aws_iam_openid_connect_provider.github) == 0 && length(aws_iam_role.github) == 2
    error_message = "An existing provider must be reused."
  }
}

run "wildcard_repository_is_refused" {
  command = plan
  module {
    source = "../../modules/identity"
  }
  variables {
    github_actions = { subject_repository = "example-owner/*", release_environment = "dev" }
  }
  expect_failures = [var.github_actions]
}

run "wildcard_branch_is_refused" {
  command = plan
  module {
    source = "../../modules/identity"
  }
  variables {
    github_actions = { subject_repository = "example-owner/example-repository", release_environment = "dev", publish_branches = ["*"] }
  }
  expect_failures = [var.github_actions]
}
