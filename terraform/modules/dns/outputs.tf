output "name_servers" {
  description = "Name servers to set at the registrar of a created public zone. Empty for an existing zone."
  value       = flatten(aws_route53_zone.this[*].name_servers)
}
