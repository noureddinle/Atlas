resource "aws_service_discovery_service" "this" {
  name        = "documents"
  description = "Private name of the documents service"

  dns_config {
    namespace_id   = var.discovery_namespace_id
    routing_policy = "MULTIVALUE"

    dns_records {
      type = "A"
      ttl  = 10
    }
  }

  # ECS reports the health of each task.
  health_check_custom_config {}

  tags = { Service = "documents" }
}
