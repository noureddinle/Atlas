resource "aws_ecs_task_definition" "this" {
  for_each = var.models

  family                   = "${var.name_prefix}-${each.key}"
  requires_compatibilities = ["EC2"]
  network_mode             = "awsvpc"
  execution_role_arn       = each.value.roles.execution_arn
  # Holds no permissions: weights come from Hugging Face at the revision pinned in the image.
  task_role_arn = each.value.roles.task_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  # Survives task restarts on the same instance. A new instance downloads the weights again.
  volume {
    name = "models"

    docker_volume_configuration {
      scope         = "shared"
      autoprovision = true
      driver        = "local"
    }
  }

  container_definitions = jsonencode([
    {
      name                 = each.key
      image                = each.value.image
      essential            = true
      memory               = each.value.memory_mb
      resourceRequirements = [{ type = "GPU", value = "1" }]
      portMappings         = [{ containerPort = each.value.container_port, protocol = "tcp" }]
      mountPoints          = [{ sourceVolume = "models", containerPath = "/models", readOnly = false }]
      secrets              = [for name in sort(keys(each.value.secrets)) : { name = name, valueFrom = each.value.secrets[name] }]

      environment = [
        # vLLM closes idle connections after 5 seconds by default. A load balancer would keep
        # reusing them and return 502 errors.
        { name = "VLLM_HTTP_TIMEOUT_KEEP_ALIVE", value = "130" },
      ]

      # 300 seconds is the longest start period ECS accepts, so the remaining startup time is
      # spread over ten retries.
      healthCheck = {
        command = [
          "CMD", "python3", "-c",
          "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${each.value.container_port}/health', timeout=8)",
        ]
        startPeriod = 300
        interval    = max(30, ceil((each.value.startup_timeout_seconds - 300) / 10))
        timeout     = 10
        retries     = 10
      }

      linuxParameters = {
        initProcessEnabled = true
        # Used by PyTorch for communication between processes.
        sharedMemorySize = 4096
      }
      stopTimeout = 60

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.this[each.key].name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "ecs"
        }
      }
    },
  ])

  tags = { Service = each.key }
}
