# Containers only. Terraform never creates or reads a secret version, so no value reaches the
# configuration, the plan or the state. See "Secret provisioning" in terraform/README.md.
resource "aws_secretsmanager_secret" "this" {
  for_each = var.secrets

  name                    = "${var.name_prefix}-${each.key}"
  description             = each.value.description
  recovery_window_in_days = var.recovery_window_days
}
