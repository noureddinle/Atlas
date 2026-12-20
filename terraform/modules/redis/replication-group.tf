resource "aws_elasticache_replication_group" "this" {
  replication_group_id = "${var.name_prefix}-redis"
  description          = "Atlas rate limits, stream coordination and notifications"

  engine         = "valkey"
  engine_version = var.engine_version
  # Upgrade by changing engine_version, so Terraform and the cluster never disagree.
  auto_minor_version_upgrade = false
  parameter_group_name       = aws_elasticache_parameter_group.this.name

  # The application uses a plain ioredis client, which needs a single primary endpoint.
  cluster_mode               = "disabled"
  node_type                  = var.node_type
  num_cache_clusters         = var.node_count
  automatic_failover_enabled = var.node_count > 1
  multi_az_enabled           = var.node_count > 1

  port               = local.port
  subnet_group_name  = aws_elasticache_subnet_group.this.name
  security_group_ids = [aws_security_group.this.id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  auth_token_wo              = var.auth_token
  auth_token_wo_version      = var.auth_token_version
  auth_token_update_strategy = var.auth_token_update_strategy

  snapshot_retention_limit = var.snapshot_retention_days
  maintenance_window       = var.maintenance_window
}
