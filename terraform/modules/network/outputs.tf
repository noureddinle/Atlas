output "vpc_id" {
  description = "ID of the VPC."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "Public subnet IDs by Availability Zone, for the public load balancer."
  value       = { for zone, subnet in aws_subnet.public : zone => subnet.id }
}

output "public_subnet_cidrs" {
  description = "Public subnet ranges, which contain every address of the public load balancer."
  value       = values(local.public_subnets)
}

output "application_subnet_ids" {
  description = "Private application subnet IDs by Availability Zone."
  value       = { for zone, subnet in aws_subnet.application : zone => subnet.id }
}

output "database_subnet_ids" {
  description = "Isolated database subnet IDs by Availability Zone."
  value       = { for zone, subnet in aws_subnet.database : zone => subnet.id }
}

output "security_group_ids" {
  description = "Security group ID of each workload."
  value       = { for name, group in aws_security_group.this : name => group.id }
}

output "service_ports" {
  description = "Container port of each workload that accepts connections."
  value       = local.service_ports
}

output "discovery_namespace" {
  description = "Cloud Map namespace used for private service names."
  value = {
    id   = aws_service_discovery_private_dns_namespace.this.id
    name = aws_service_discovery_private_dns_namespace.this.name
  }
}

output "nat_public_ips" {
  description = "Fixed source addresses of outbound traffic, for provider allowlists."
  value       = { for zone, address in aws_eip.nat : zone => address.public_ip }
}
