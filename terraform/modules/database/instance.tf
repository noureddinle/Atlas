# A plain instance rather than RDS Proxy: pg-boss and LISTEN/NOTIFY need session connections.
resource "aws_db_instance" "this" {
  identifier = "${var.name_prefix}-postgres"

  engine                      = "postgres"
  engine_version              = var.engine_version
  auto_minor_version_upgrade  = true
  allow_major_version_upgrade = false
  instance_class              = var.instance_class
  parameter_group_name        = aws_db_parameter_group.this.name

  db_name  = "atlas"
  username = "atlas_admin"
  # RDS creates, stores and rotates the master password in Secrets Manager.
  manage_master_user_password = true

  storage_type          = "gp3"
  storage_encrypted     = true
  allocated_storage     = var.storage.allocated_gb
  max_allocated_storage = var.storage.maximum_gb

  multi_az               = var.multi_az
  port                   = local.port
  publicly_accessible    = false
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.this.id]

  backup_retention_period   = var.backup_retention_days
  backup_window             = var.backup_window
  copy_tags_to_snapshot     = true
  delete_automated_backups  = false
  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = false
  final_snapshot_identifier = "${var.name_prefix}-postgres-final"

  maintenance_window              = var.maintenance_window
  apply_immediately               = var.apply_immediately
  enabled_cloudwatch_logs_exports = var.log_exports
}
