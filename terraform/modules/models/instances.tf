data "aws_ssm_parameter" "gpu_ami" {
  count = var.capacity.ami_id == null ? 1 : 0

  name = "/aws/service/ecs/optimized-ami/amazon-linux-2023/gpu/recommended/image_id"
}

resource "aws_launch_template" "gpu" {
  name                   = "${var.name_prefix}-gpu"
  description            = "GPU container instances"
  update_default_version = true
  image_id               = var.capacity.ami_id != null ? var.capacity.ami_id : data.aws_ssm_parameter.gpu_ami[0].insecure_value
  instance_type          = var.capacity.instance_type
  vpc_security_group_ids = [var.network.instance_security_group_id]

  iam_instance_profile {
    arn = aws_iam_instance_profile.instance.arn
  }

  # Holds the container images and the downloaded weights.
  block_device_mappings {
    device_name = "/dev/xvda"

    ebs {
      volume_type           = "gp3"
      volume_size           = var.capacity.root_volume_gb
      encrypted             = true
      delete_on_termination = true
    }
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  # ECS_AWSVPC_BLOCK_IMDS keeps the instance role out of reach of the model containers.
  user_data = base64encode(<<-EOT
    #!/bin/bash
    cat >> /etc/ecs/ecs.config <<'CONFIG'
    ECS_CLUSTER=${var.cluster.name}
    ECS_AWSVPC_BLOCK_IMDS=true
    ECS_ENABLE_AWSLOGS_EXECUTIONROLE_OVERRIDE=true
    ECS_IMAGE_PULL_BEHAVIOR=prefer-cached
    CONFIG
  EOT
  )

  tag_specifications {
    resource_type = "instance"
    tags          = { Name = "${var.name_prefix}-gpu" }
  }

  tag_specifications {
    resource_type = "volume"
    tags          = { Name = "${var.name_prefix}-gpu" }
  }
}

# ECS starts an instance when a model task is waiting for a GPU and removes idle ones.
resource "aws_autoscaling_group" "gpu" {
  name                  = "${var.name_prefix}-gpu"
  min_size              = 0
  max_size              = var.capacity.max_instances
  vpc_zone_identifier   = local.gpu_subnet_ids
  protect_from_scale_in = true

  launch_template {
    id      = aws_launch_template.gpu.id
    version = aws_launch_template.gpu.latest_version
  }

  # ECS adds this tag to groups it manages; declaring it prevents a permanent difference.
  tag {
    key                 = "AmazonECSManaged"
    value               = "true"
    propagate_at_launch = true
  }

  lifecycle {
    # ECS managed scaling owns the instance count.
    ignore_changes = [desired_capacity]

    precondition {
      condition     = contains(data.aws_ec2_instance_type.gpu.supported_architectures, "x86_64")
      error_message = "${var.capacity.instance_type} is not an x86_64 instance type. The model images are built for x86_64."
    }

    precondition {
      condition     = local.gpus_per_instance * var.capacity.max_instances >= length(var.models)
      error_message = "${length(var.models)} models are enabled, but max_instances x ${var.capacity.instance_type} provides only ${local.gpus_per_instance * var.capacity.max_instances} GPUs. Each model needs its own."
    }

    precondition {
      condition     = alltrue([for model in values(var.models) : local.memory_per_gpu_mb >= model.minimum_gpu_memory_mb])
      error_message = "${var.capacity.instance_type} has ${local.memory_per_gpu_mb} MiB per GPU, less than an enabled model requires."
    }

    precondition {
      condition     = alltrue([for model in values(var.models) : model.memory_mb < data.aws_ec2_instance_type.gpu.memory_size])
      error_message = "An enabled model reserves as much memory as a whole ${var.capacity.instance_type}. Leave at least 2 GiB for the system."
    }

    precondition {
      condition     = length(local.gpu_subnet_ids) > 0
      error_message = "${var.capacity.instance_type} is not offered in any Availability Zone of this network."
    }

    precondition {
      condition     = data.aws_servicequotas_service_quota.gpu_vcpus.value >= data.aws_ec2_instance_type.gpu.default_vcpus * var.capacity.max_instances
      error_message = "The account's G instance quota is ${data.aws_servicequotas_service_quota.gpu_vcpus.value} vCPUs, below the ${data.aws_ec2_instance_type.gpu.default_vcpus * var.capacity.max_instances} required. Request an increase of quota L-DB2E81BA."
    }
  }
}
