resource "aws_vpc" "this" {
  cidr_block = var.vpc_cidr

  # Both are required by private DNS: Cloud Map, interface endpoints and private hosted zones.
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = var.name_prefix }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id

  tags = { Name = var.name_prefix }
}

# Strips the default group's allow-all rules so nothing can rely on them.
resource "aws_default_security_group" "this" {
  vpc_id = aws_vpc.this.id

  tags = { Name = "${var.name_prefix}-default-unused" }
}
