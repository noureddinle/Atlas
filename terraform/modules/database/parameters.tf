resource "aws_db_parameter_group" "this" {
  name        = "${var.name_prefix}-postgres16"
  family      = "postgres16"
  description = "Atlas PostgreSQL 16 settings"

  # Reject every connection that does not use TLS.
  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
}
