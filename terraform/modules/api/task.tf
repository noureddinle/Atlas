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
  family                   = "${var.name_prefix}-api"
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
      name         = "api"
      image        = var.image
      essential    = true
      dependsOn    = [{ containerName = "rds-ca", condition = "SUCCESS" }]
      portMappings = [{ containerPort = var.container_port, protocol = "tcp" }]
      environment  = [for name in sort(keys(local.environment)) : { name = name, value = local.environment[name] }]
      secrets      = [for name in sort(keys(var.secrets)) : { name = name, valueFrom = var.secrets[name] }]

      # Match the load balancer's liveness probe. Dependency checks belong to /health/ready.
      healthCheck = {
        command     = ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:${var.container_port}/health"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 30
      }

      linuxParameters        = { initProcessEnabled = true }
      readonlyRootFilesystem = true
      stopTimeout            = 60
      mountPoints            = [{ sourceVolume = "rds-ca", containerPath = var.database_tls.ca_directory, readOnly = true }]
      logConfiguration       = local.log_configuration
    },
  ])

  tags = { Service = "api" }
}
