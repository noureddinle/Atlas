module "redis" {
  source = "../../modules/redis"
  count  = var.redis == null ? 0 : 1

  name_prefix = local.name_prefix
  network = {
    vpc_id     = module.network.vpc_id
    subnet_ids = values(module.network.database_subnet_ids)
  }
  client_security_group_ids = local.redis_clients

  node_type               = var.redis.node_type
  node_count              = var.redis.node_count
  snapshot_retention_days = var.redis.snapshot_retention_days

  auth_token                 = var.redis_auth_token
  auth_token_version         = var.redis.auth_token_version
  auth_token_update_strategy = var.redis.auth_token_update_strategy
}
