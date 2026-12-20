variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region that hosts the network."
  type        = string
  nullable    = false
}

variable "vpc_cidr" {
  description = "IPv4 range of the VPC. Subnets are carved out of it automatically."
  type        = string
  nullable    = false

  validation {
    condition = (
      can(cidrnetmask(var.vpc_cidr)) &&
      try(cidrhost(var.vpc_cidr, 0) == split("/", var.vpc_cidr)[0], false) &&
      try(tonumber(split("/", var.vpc_cidr)[1]) >= 16 && tonumber(split("/", var.vpc_cidr)[1]) <= 19, false)
    )
    error_message = "vpc_cidr must be a canonical IPv4 network between /16 and /19, for example 10.20.0.0/16."
  }
}

variable "availability_zones" {
  description = "Availability Zones to use, in a fixed order. Append new zones at the end: the position decides each subnet's range."
  type        = list(string)
  nullable    = false

  validation {
    condition = (
      length(var.availability_zones) >= 2 &&
      length(var.availability_zones) <= 4 &&
      length(distinct(var.availability_zones)) == length(var.availability_zones) &&
      alltrue([for zone in var.availability_zones : startswith(zone, var.aws_region)])
    )
    error_message = "availability_zones must list two to four different zones of aws_region."
  }
}

variable "nat_gateway_mode" {
  description = "Outbound internet access of the private application subnets: none, single (one shared gateway) or per_az (one gateway per zone)."
  type        = string
  nullable    = false

  validation {
    condition     = contains(["none", "single", "per_az"], var.nat_gateway_mode)
    error_message = "nat_gateway_mode must be none, single or per_az."
  }
}

variable "interface_endpoints" {
  description = "AWS services to reach through billed interface endpoints instead of NAT, for example ecr.api or secretsmanager."
  type        = set(string)
  default     = []
  nullable    = false
}

variable "public_ingress_cidrs" {
  description = "IPv4 ranges allowed to open connections to the public load balancer."
  type        = set(string)
  nullable    = false

  validation {
    condition     = length(var.public_ingress_cidrs) > 0 && alltrue([for cidr in var.public_ingress_cidrs : can(cidrnetmask(cidr))])
    error_message = "public_ingress_cidrs must contain at least one IPv4 CIDR range."
  }
}

variable "webhook_delivery_ports" {
  description = "TCP ports the webhooks service may call on merchant endpoints."
  type        = set(number)
  nullable    = false

  validation {
    condition     = alltrue([for port in var.webhook_delivery_ports : port >= 1 && port <= 65535 && floor(port) == port])
    error_message = "webhook_delivery_ports must contain TCP port numbers."
  }
}
