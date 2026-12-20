resource "aws_service_discovery_service" "this" {
  name        = "chat"
  description = "Private name of the chat service"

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

  tags = { Service = "chat" }
}
