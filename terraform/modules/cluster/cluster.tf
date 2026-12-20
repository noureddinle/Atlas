# Fargate services name their launch type, so the cluster needs no default capacity provider.
# The models module attaches GPU capacity when models are enabled.
resource "aws_ecs_cluster" "this" {
  name = var.name

  setting {
    name  = "containerInsights"
    value = var.container_insights
  }
}
