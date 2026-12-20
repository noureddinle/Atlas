# Facts about the chosen instance type, checked during plan so that an impossible GPU request
# fails before anything is created.
data "aws_ec2_instance_type" "gpu" {
  instance_type = var.capacity.instance_type
}

data "aws_ec2_instance_type_offerings" "gpu" {
  location_type = "availability-zone"

  filter {
    name   = "instance-type"
    values = [var.capacity.instance_type]
  }
}

# vCPU limit of "Running On-Demand G and VT instances". New accounts often start at 0.
data "aws_servicequotas_service_quota" "gpu_vcpus" {
  service_code = "ec2"
  quota_code   = "L-DB2E81BA"
}

locals {
  gpus_per_instance = sum(concat([0], [for gpu in data.aws_ec2_instance_type.gpu.gpus : gpu.count]))
  memory_per_gpu_mb = local.gpus_per_instance == 0 ? 0 : data.aws_ec2_instance_type.gpu.total_gpu_memory / local.gpus_per_instance

  # Zones without this instance type are skipped instead of failing launches at random.
  gpu_subnet_ids = [
    for zone, subnet_id in var.network.subnet_ids : subnet_id
    if contains(data.aws_ec2_instance_type_offerings.gpu.locations, zone)
  ]
}
