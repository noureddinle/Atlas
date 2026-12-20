module "migrations" {
  source = "../../modules/migrations"
  count  = var.migrations == null ? 0 : 1

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  image       = "${module.registry.repository_urls["migrations"]}@${var.migrations.image_digest}"
  compute = {
    cpu          = var.migrations.cpu
    memory       = var.migrations.memory
    architecture = var.cpu_architecture
  }
  roles                   = local.service_roles["migrations"]
  log_group               = local.log_groups["migrations"]
  database_url_secret_arn = module.secrets.secret_arns["migrations-database-url"]
  database_tls            = module.database[0].client_tls
}
