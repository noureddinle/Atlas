module "cluster" {
  source = "../../modules/cluster"

  name               = local.name_prefix
  container_insights = var.container_insights
}
