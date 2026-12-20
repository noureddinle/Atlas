# Exactly one task. Voice grants are single-use records kept in process memory, so a grant issued
# by one task is unknown to another. Deployments stop the old task before starting the new one.
# Raising this number requires a shared grant store in the application first.
resource "aws_ecs_service" "this" {
  name            = "${var.name_prefix}-chat"
  cluster         = var.cluster.arn
  task_definition = aws_ecs_task_definition.this.arn
  launch_type     = "FARGATE"
  desired_count   = 1

  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100
  availability_zone_rebalancing      = "DISABLED"
  health_check_grace_period_seconds  = length(var.target_group_arns) > 0 ? 60 : null
  wait_for_steady_state              = true

  enable_ecs_managed_tags = true
  propagate_tags          = "SERVICE"
  tags                    = { Service = "chat" }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.network.subnet_ids
    security_groups  = [var.network.security_group_id]
    assign_public_ip = false
  }

  service_registries {
    registry_arn = aws_service_discovery_service.this.arn
  }

  dynamic "load_balancer" {
    for_each = var.target_group_arns

    content {
      target_group_arn = load_balancer.value
      container_name   = "chat"
      container_port   = var.container_port
    }
  }
}
