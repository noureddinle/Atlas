resource "aws_db_subnet_group" "this" {
  name        = "${var.name_prefix}-postgres"
  description = "Isolated subnets without an internet route"
  subnet_ids  = var.network.subnet_ids
}
