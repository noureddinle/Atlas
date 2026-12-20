resource "aws_ecs_task_definition" "this" {
  family                   = "${var.name_prefix}-chat"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.compute.cpu
  memory                   = var.compute.memory
  execution_role_arn       = var.roles.execution_arn
  # Holds no permissions: the service calls no AWS API.
  task_role_arn = var.roles.task_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = var.compute.architecture
  }

  container_definitions = jsonencode([
    {
      name         = "chat"
      image        = var.image
      essential    = true
      portMappings = [{ containerPort = var.container_port, protocol = "tcp" }]
      environment  = [for name in sort(keys(local.environment)) : { name = name, value = local.environment[name] }]
      secrets      = [for name in sort(keys(var.secrets)) : { name = name, valueFrom = var.secrets[name] }]

      # /health is liveness. /ready also probes the models and the API, whose outages must not
      # restart this service. The image has no curl or wget.
      healthCheck = {
        command = [
          "CMD", "python", "-c",
          "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${var.container_port}/health', timeout=4)",
        ]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 60
      }

      linuxParameters        = { initProcessEnabled = true }
      readonlyRootFilesystem = true
      stopTimeout            = 30
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.this.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "ecs"
        }
      }
    },
  ])

  tags = { Service = "chat" }
}
