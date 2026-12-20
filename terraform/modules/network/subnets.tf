locals {
  zone_index = { for index, zone in var.availability_zones : zone => index }

  # For a /16 VPC: public 10.x.0-3.0/24, database 10.x.8-11.0/24, application 10.x.16/32/48/64.0/20.
  public_subnets      = { for zone, index in local.zone_index : zone => cidrsubnet(var.vpc_cidr, 8, index) }
  database_subnets    = { for zone, index in local.zone_index : zone => cidrsubnet(var.vpc_cidr, 8, index + 8) }
  application_subnets = { for zone, index in local.zone_index : zone => cidrsubnet(var.vpc_cidr, 4, index + 1) }
}

# Load balancer and NAT addresses only; nothing receives a public IP automatically.
resource "aws_subnet" "public" {
  for_each = local.public_subnets

  vpc_id                  = aws_vpc.this.id
  availability_zone       = each.key
  cidr_block              = each.value
  map_public_ip_on_launch = false

  tags = { Name = "${var.name_prefix}-public-${each.key}" }
}

resource "aws_subnet" "application" {
  for_each = local.application_subnets

  vpc_id                  = aws_vpc.this.id
  availability_zone       = each.key
  cidr_block              = each.value
  map_public_ip_on_launch = false

  tags = { Name = "${var.name_prefix}-application-${each.key}" }
}

resource "aws_subnet" "database" {
  for_each = local.database_subnets

  vpc_id                  = aws_vpc.this.id
  availability_zone       = each.key
  cidr_block              = each.value
  map_public_ip_on_launch = false

  tags = { Name = "${var.name_prefix}-database-${each.key}" }
}
