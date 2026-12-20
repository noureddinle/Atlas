locals {
  log_configuration = {
    logDriver = "awslogs"
    options = {
      awslogs-group         = aws_cloudwatch_log_group.this.name
      awslogs-region        = var.aws_region
      awslogs-stream-prefix = "ecs"
    }
  }
}

resource "aws_ecs_task_definition" "this" {
  family                   = "${var.name_prefix}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.compute.cpu
  memory                   = var.compute.memory
  execution_role_arn       = var.roles.execution_arn
  task_role_arn            = var.roles.task_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = var.compute.architecture
  }

  volume {
    name = "rds-ca"
  }

  container_definitions = jsonencode([
    {
      name      = "rds-ca"
      image     = var.image
      essential = false
      # Fargate volumes belong to root.
      user             = "0"
      command          = var.database_tls.download_command
      mountPoints      = [{ sourceVolume = "rds-ca", containerPath = var.database_tls.ca_directory, readOnly = false }]
      logConfiguration = local.log_configuration
    },
    {
      name        = "worker"
      image       = var.image
      essential   = true
      dependsOn   = [{ containerName = "rds-ca", condition = "SUCCESS" }]
      environment = [for name in sort(keys(local.environment)) : { name = name, value = local.environment[name] }]
      secrets     = [for name in sort(keys(var.secrets)) : { name = name, valueFrom = var.secrets[name] }]

      # No health check: the worker serves no HTTP. ECS replaces it when the process exits, and an
      # alarm watches the running count.

      linuxParameters        = { initProcessEnabled = true }
      readonlyRootFilesystem = true
      # Long enough for pg-boss to finish or release the active jobs.
      stopTimeout      = 60
      mountPoints      = [{ sourceVolume = "rds-ca", containerPath = var.database_tls.ca_directory, readOnly = true }]
      logConfiguration = local.log_configuration
    },
  ])

  tags = { Service = "worker" }
}
