module "database" {
  source = "../../modules/database"
  count  = var.database == null ? 0 : 1

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  network = {
    vpc_id     = module.network.vpc_id
    subnet_ids = values(module.network.database_subnet_ids)
  }
  client_security_group_ids = local.database_clients

  instance_class = var.database.instance_class
  storage = {
    allocated_gb = var.database.allocated_gb
    maximum_gb   = var.database.maximum_gb
  }
  multi_az              = var.database.multi_az
  backup_retention_days = var.database.backup_retention_days
  deletion_protection   = var.database.deletion_protection
  apply_immediately     = var.database.apply_immediately
  log_exports           = var.database.log_exports
}
