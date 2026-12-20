module "identity" {
  source = "../../modules/identity"

  name_prefix    = local.name_prefix
  aws_account_id = var.aws_account_id
  aws_region     = var.aws_region
  github_actions = var.github_actions

  workloads = {
    for workload in local.workloads : workload => {
      repository_arn = module.registry.repository_arns[workload]
      log_group_name = local.log_groups[workload].name
    }
  }
}
