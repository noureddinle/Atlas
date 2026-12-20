# Private names for service-to-service calls, for example chat.atlas-dev.internal.
resource "aws_service_discovery_private_dns_namespace" "this" {
  name        = "${var.name_prefix}.internal"
  description = "Private service names of ${var.name_prefix}"
  vpc         = aws_vpc.this.id
}
