locals {
  workload_subnets = {
    cloud_run = {
      name = "${var.name}-run"
      cidr = var.cloud_run_subnet_cidr
    }
    inference = {
      name = "${var.name}-inference"
      cidr = var.inference_subnet_cidr
    }
  }

  address_ranges = {
    cloud_run        = var.cloud_run_subnet_cidr
    inference        = var.inference_subnet_cidr
    private_services = var.private_services_cidr
  }

  private_ranges = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]

  ranges_are_private = alltrue([
    for cidr in values(local.address_ranges) : anytrue([
      for private_cidr in local.private_ranges : try(
        tonumber(split("/", cidr)[1]) >= tonumber(split("/", private_cidr)[1]) &&
        cidrhost("${cidrhost(cidr, 0)}/${split("/", private_cidr)[1]}", 0) == cidrhost(private_cidr, 0),
        false
      )
    ])
  ])

  range_pairs = [
    [var.cloud_run_subnet_cidr, var.inference_subnet_cidr],
    [var.cloud_run_subnet_cidr, var.private_services_cidr],
    [var.inference_subnet_cidr, var.private_services_cidr],
  ]

  # Two IPv4 ranges overlap when they have the same network address at the
  # shorter prefix length. This also catches one range containing another.
  ranges_are_disjoint = alltrue([
    for pair in local.range_pairs : try(
      cidrhost("${cidrhost(pair[0], 0)}/${min(tonumber(split("/", pair[0])[1]), tonumber(split("/", pair[1])[1]))}", 0) !=
      cidrhost("${cidrhost(pair[1], 0)}/${min(tonumber(split("/", pair[0])[1]), tonumber(split("/", pair[1])[1]))}", 0),
      false
    )
  ])
}
