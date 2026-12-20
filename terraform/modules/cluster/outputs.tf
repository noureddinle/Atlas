output "cluster" {
  description = "ECS cluster shared by every workload."
  value = {
    arn  = aws_ecs_cluster.this.arn
    name = aws_ecs_cluster.this.name
  }
}
