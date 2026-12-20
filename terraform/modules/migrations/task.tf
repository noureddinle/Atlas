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

# A definition only. Terraform never runs it: see "Running migrations" in terraform/README.md.
resource "aws_ecs_task_definition" "this" {
  family                   = "${var.name_prefix}-migrations"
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
      name      = "migrations"
      image     = var.image
      essential = true
      # Replaces the image's default command, which controls a Cloud SQL proxy sidecar.
      command                = ["node", "dist/cli/migrate.js", "up"]
      dependsOn              = [{ containerName = "rds-ca", condition = "SUCCESS" }]
      secrets                = [{ name = "DATABASE_URL", valueFrom = var.database_url_secret_arn }]
      readonlyRootFilesystem = true
      stopTimeout            = 120
      mountPoints            = [{ sourceVolume = "rds-ca", containerPath = var.database_tls.ca_directory, readOnly = true }]
      logConfiguration       = local.log_configuration
    },
  ])

  tags = { Service = "migrations" }
}
