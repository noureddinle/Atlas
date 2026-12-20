resource "aws_cloudwatch_log_group" "this" {
  for_each = var.models

  name              = each.value.log_group.name
  retention_in_days = each.value.log_group.retention_days
}
