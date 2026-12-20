# Pulls events from SQS, so it needs no load balancer, public address or discovery name.
resource "aws_ecs_service" "this" {
  name            = "${var.name_prefix}-webhooks"
  cluster         = var.cluster.arn
  task_definition = aws_ecs_task_definition.this.arn
  launch_type     = "FARGATE"
  desired_count   = var.task_count

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  availability_zone_rebalancing      = "ENABLED"
  wait_for_steady_state              = true

  enable_ecs_managed_tags = true
  propagate_tags          = "SERVICE"
  tags                    = { Service = "webhooks" }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.network.subnet_ids
    security_groups  = [var.network.security_group_id]
    assign_public_ip = false
  }

  depends_on = [aws_iam_role_policy.runtime]
}
