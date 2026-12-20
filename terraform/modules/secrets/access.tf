locals {
  # workload => names of the secrets its execution role injects
  readable_secrets = {
    for reader in setunion([], [for secret in values(var.secrets) : secret.readers]...) :
    reader => sort([for name, secret in var.secrets : name if contains(secret.readers, reader)])
  }
}

data "aws_iam_policy_document" "read" {
  for_each = local.readable_secrets

  statement {
    sid       = "ReadInjectedSecrets"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [for name in each.value : aws_secretsmanager_secret.this[name].arn]
  }
}

resource "aws_iam_role_policy" "read" {
  for_each = local.readable_secrets

  name   = "read-injected-secrets"
  role   = var.execution_role_names[each.key]
  policy = data.aws_iam_policy_document.read[each.key].json
}
