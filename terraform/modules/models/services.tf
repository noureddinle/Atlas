resource "aws_ecs_service" "this" {
  for_each = var.models

  name            = "${var.name_prefix}-${each.key}"
  cluster         = var.cluster.arn
  task_definition = aws_ecs_task_definition.this[each.key].arn
  desired_count   = 1

  # A GPU is expensive, so deployments free it before starting the new version instead of
  # running both. The model is unavailable while the new task loads its weights.
  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100
  availability_zone_rebalancing      = "DISABLED"
  health_check_grace_period_seconds  = length(each.value.target_group_arns) > 0 ? each.value.startup_timeout_seconds : null

  # Provisioning an instance and downloading weights can outlast an apply, so watch the service
  # in ECS instead of waiting here.
  wait_for_steady_state = false

  enable_ecs_managed_tags = true
  propagate_tags          = "SERVICE"
  tags                    = { Service = each.key }

  capacity_provider_strategy {
    capacity_provider = aws_ecs_capacity_provider.gpu.name
    weight            = 1
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets         = local.gpu_subnet_ids
    security_groups = [each.value.security_group_id]
  }

  dynamic "service_registries" {
    for_each = each.value.discoverable ? [aws_service_discovery_service.this[each.key].arn] : []

    content {
      registry_arn = service_registries.value
    }
  }

  dynamic "load_balancer" {
    for_each = each.value.target_group_arns

    content {
      target_group_arn = load_balancer.value
      container_name   = each.key
      container_port   = each.value.container_port
    }
  }

  depends_on = [aws_ecs_cluster_capacity_providers.this, aws_iam_role_policy.instance]
}
