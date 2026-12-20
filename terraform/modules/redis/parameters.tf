resource "aws_elasticache_parameter_group" "this" {
  name        = "${var.name_prefix}-valkey${split(".", var.engine_version)[0]}"
  family      = "valkey${split(".", var.engine_version)[0]}"
  description = "Atlas Valkey settings"

  # Rate limits, stream slots and turn locks must not disappear silently. A full cache rejects
  # writes instead, and the memory alarm warns before that happens.
  parameter {
    name  = "maxmemory-policy"
    value = "noeviction"
  }
}
