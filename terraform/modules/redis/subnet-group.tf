resource "aws_elasticache_subnet_group" "this" {
  name        = "${var.name_prefix}-redis"
  description = "Isolated subnets without an internet route"
  subnet_ids  = var.network.subnet_ids
}
