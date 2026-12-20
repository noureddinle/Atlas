module "documents" {
  source = "../../modules/documents"
  count  = local.documents_enabled ? 1 : 0

  name_prefix = local.name_prefix
  aws_region  = var.aws_region
  cluster     = module.cluster.cluster
  image       = "${module.registry.repository_urls["documents"]}@${var.services.documents.image_digest}"
  compute = {
    cpu          = var.services.documents.cpu
    memory       = var.services.documents.memory
    architecture = var.cpu_architecture
  }
  scaling = {
    min_tasks   = var.services.documents.min_tasks
    max_tasks   = var.services.documents.max_tasks
    cpu_percent = var.services.documents.cpu_percent
  }
  network                = local.service_networks["documents"]
  roles                  = local.service_roles["documents"]
  log_group              = local.log_groups["documents"]
  secrets                = local.workload_secrets["documents"]
  container_port         = module.network.service_ports["documents"]
  discovery_namespace_id = module.network.discovery_namespace.id

  settings = {
    language_model_url  = try(var.services.documents.language_model.url, "${local.private_urls.gemma}/v1")
    language_model_name = try(var.services.documents.language_model.name, local.model_names.gemma)
    embeddings = local.models_enabled.embeddings ? {
      url   = "${local.private_urls.embeddings}/v1"
      model = local.model_names.embeddings
    } : null
  }

  extra_environment = var.services.documents.environment
}
