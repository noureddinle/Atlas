# GPU capacity and model services.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name_prefix    = "atlas-dev"
  aws_account_id = "123456789012"
  aws_region     = "eu-test-1"
  cluster        = { arn = "arn:aws:ecs:eu-test-1:123456789012:cluster/atlas-dev", name = "atlas-dev" }
  network = {
    subnet_ids                 = { eu-test-1a = "subnet-a", eu-test-1c = "subnet-c" }
    instance_security_group_id = "sg-instances"
    discovery_namespace_id     = "ns-test"
  }
  capacity = { instance_type = "g6.2xlarge", max_instances = 1, root_volume_gb = 150 }
  models = {
    gemma = {
      image                   = "123456789012.dkr.ecr.eu-test-1.amazonaws.com/gemma@sha256:0000000000000000000000000000000000000000000000000000000000000001"
      container_port          = 8000
      memory_mb               = 24576
      minimum_gpu_memory_mb   = 22000
      startup_timeout_seconds = 2400
      security_group_id       = "sg-gemma"
      discoverable            = true
      target_group_arns       = {}
      secrets                 = {}
      roles                   = { execution_arn = "arn:aws:iam::123456789012:role/execution", task_arn = "arn:aws:iam::123456789012:role/task" }
      log_group               = { name = "/atlas-dev/gemma", retention_days = 30 }
    }
  }
}

run "one_gpu_per_model" {
  command = plan
  module {
    source = "../../modules/models"
  }

  assert {
    condition     = jsondecode(aws_ecs_task_definition.this["gemma"].container_definitions)[0].resourceRequirements == [{ type = "GPU", value = "1" }]
    error_message = "A model must reserve a GPU."
  }

  assert {
    condition     = aws_autoscaling_group.gpu.min_size == 0 && aws_ecs_service.this["gemma"].deployment_maximum_percent == 100
    error_message = "Idle capacity must scale to zero and a deployment must not need a second GPU."
  }

  assert {
    condition = (
      aws_launch_template.gpu.metadata_options[0].http_tokens == "required" &&
      aws_launch_template.gpu.block_device_mappings[0].ebs[0].encrypted == "true" &&
      aws_launch_template.gpu.image_id == "ami-0123456789abcdef0"
    )
    error_message = "Instances must require IMDSv2, encrypt their disk and use the AMI published by AWS."
  }

  assert {
    condition     = aws_autoscaling_group.gpu.vpc_zone_identifier == toset(["subnet-a"])
    error_message = "Zones that do not offer the instance type must be skipped."
  }

  assert {
    condition     = jsondecode(aws_ecs_task_definition.this["gemma"].container_definitions)[0].healthCheck.interval == 210
    error_message = "Health checks must tolerate the configured startup time."
  }
}

run "not_enough_gpus" {
  command = plan
  module {
    source = "../../modules/models"
  }
  override_data {
    target          = data.aws_ec2_instance_type.gpu
    override_during = plan
    values          = { gpus = [] }
  }
  expect_failures = [aws_autoscaling_group.gpu]
}

run "quota_too_low" {
  command = plan
  module {
    source = "../../modules/models"
  }
  override_data {
    target          = data.aws_servicequotas_service_quota.gpu_vcpus
    override_during = plan
    values          = { value = 0 }
  }
  expect_failures = [aws_autoscaling_group.gpu]
}

run "gpu_too_small" {
  command = plan
  module {
    source = "../../modules/models"
  }
  override_data {
    target          = data.aws_ec2_instance_type.gpu
    override_during = plan
    values          = { total_gpu_memory = 16384 }
  }
  expect_failures = [aws_autoscaling_group.gpu]
}

run "type_not_offered" {
  command = plan
  module {
    source = "../../modules/models"
  }
  override_data {
    target          = data.aws_ec2_instance_type_offerings.gpu
    override_during = plan
    values          = { locations = [] }
  }
  expect_failures = [aws_autoscaling_group.gpu]
}

run "cpu_instance_is_refused" {
  command = plan
  module {
    source = "../../modules/models"
  }
  variables {
    capacity = { instance_type = "m7i.large", max_instances = 1, root_volume_gb = 150 }
  }
  expect_failures = [var.capacity]
}
