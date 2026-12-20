module "network" {
  source = "../../modules/network"

  name_prefix            = local.name_prefix
  aws_region             = var.aws_region
  vpc_cidr               = var.network.vpc_cidr
  availability_zones     = var.network.availability_zones
  nat_gateway_mode       = var.network.nat_gateway_mode
  interface_endpoints    = var.network.interface_endpoints
  webhook_delivery_ports = var.network.webhook_delivery_ports
  public_ingress_cidrs   = var.edge == null ? ["0.0.0.0/0"] : var.edge.allowed_cidrs
}
