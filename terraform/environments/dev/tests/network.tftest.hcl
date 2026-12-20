# Network isolation: subnets, routes and the rules between workloads.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name_prefix            = "atlas-dev"
  aws_region             = "eu-test-1"
  vpc_cidr               = "10.20.0.0/16"
  availability_zones     = ["eu-test-1a", "eu-test-1b"]
  nat_gateway_mode       = "single"
  public_ingress_cidrs   = ["0.0.0.0/0"]
  webhook_delivery_ports = [443]
}

run "subnets_are_separate" {
  command = plan
  module {
    source = "../../modules/network"
  }

  assert {
    condition = (
      tolist(values(aws_subnet.public)[*].cidr_block) == tolist(["10.20.0.0/24", "10.20.1.0/24"]) &&
      tolist(values(aws_subnet.database)[*].cidr_block) == tolist(["10.20.8.0/24", "10.20.9.0/24"]) &&
      tolist(values(aws_subnet.application)[*].cidr_block) == tolist(["10.20.16.0/20", "10.20.32.0/20"])
    )
    error_message = "Public, database and application subnets must use fixed, separate ranges."
  }

  assert {
    condition     = alltrue([for subnet in concat(values(aws_subnet.public), values(aws_subnet.application), values(aws_subnet.database)) : !subnet.map_public_ip_on_launch])
    error_message = "No subnet may assign public addresses automatically."
  }
}

run "only_application_subnets_use_nat" {
  command = plan
  module {
    source = "../../modules/network"
  }

  assert {
    condition     = length(aws_nat_gateway.this) == 1 && length(aws_route.application_internet) == 2
    error_message = "One shared gateway must serve both application subnets."
  }

  assert {
    condition     = length(aws_route_table_association.database) == 2 && aws_route.public_internet.destination_cidr_block == "0.0.0.0/0"
    error_message = "Database subnets must use their own table, which has no internet route."
  }
}

run "nat_per_zone" {
  command = plan
  module {
    source = "../../modules/network"
  }
  variables {
    nat_gateway_mode = "per_az"
  }

  assert {
    condition     = length(aws_nat_gateway.this) == 2
    error_message = "per_az must create one gateway in each zone."
  }
}

run "no_nat" {
  command = plan
  module {
    source = "../../modules/network"
  }
  variables {
    nat_gateway_mode = "none"
  }

  assert {
    condition     = length(aws_nat_gateway.this) == 0 && length(aws_eip.nat) == 0 && length(aws_route.application_internet) == 0
    error_message = "none must leave no gateway, address or route behind."
  }
}

run "workload_connections" {
  command = plan
  module {
    source = "../../modules/network"
  }

  assert {
    condition = sort(keys(aws_vpc_security_group_ingress_rule.connection)) == sort(keys(aws_vpc_security_group_egress_rule.connection)) && sort(keys(aws_vpc_security_group_ingress_rule.connection)) == tolist([
      "api-to-chat", "api-to-documents", "chat-to-private-edge", "documents-to-embeddings", "documents-to-gemma",
      "private-edge-to-api", "private-edge-to-gemma", "private-edge-to-whisper", "public-edge-to-api",
      "public-edge-to-chat", "worker-to-chat", "worker-to-documents",
    ])
    error_message = "The allowed connections changed. Update this list only for a reviewed change."
  }

  assert {
    condition     = alltrue([for rule in values(aws_vpc_security_group_ingress_rule.connection) : rule.cidr_ipv4 == null && rule.from_port == rule.to_port])
    error_message = "Workloads must accept traffic from security groups on one port, never from address ranges."
  }

  assert {
    condition     = sort(keys(aws_vpc_security_group_ingress_rule.public)) == tolist(["443-0.0.0.0/0", "80-0.0.0.0/0"])
    error_message = "Only the public load balancer may accept outside traffic, on ports 80 and 443."
  }

  assert {
    condition     = alltrue([for rule in values(aws_vpc_security_group_egress_rule.internet) : rule.from_port == 443])
    error_message = "Internet egress must be limited to HTTPS by default."
  }
}

run "extra_webhook_port" {
  command = plan
  module {
    source = "../../modules/network"
  }
  variables {
    webhook_delivery_ports = [8443]
  }

  assert {
    condition     = length([for name in keys(aws_vpc_security_group_egress_rule.internet) : name if startswith(name, "webhooks-")]) == 2 && contains(keys(aws_vpc_security_group_egress_rule.internet), "webhooks-443")
    error_message = "Extra delivery ports must be added to 443, which AWS APIs always need."
  }
}

run "one_zone_is_refused" {
  command = plan
  module {
    source = "../../modules/network"
  }
  variables {
    availability_zones = ["eu-test-1a"]
  }
  expect_failures = [var.availability_zones]
}

run "small_vpc_is_refused" {
  command = plan
  module {
    source = "../../modules/network"
  }
  variables {
    vpc_cidr = "10.20.0.0/24"
  }
  expect_failures = [var.vpc_cidr]
}
