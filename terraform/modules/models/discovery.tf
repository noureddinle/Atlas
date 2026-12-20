resource "aws_service_discovery_service" "this" {
  for_each = { for name, model in var.models : name => model if model.discoverable }

  name        = each.key
  description = "Private name of the ${each.key} model"

  dns_config {
    namespace_id   = var.network.discovery_namespace_id
    routing_policy = "MULTIVALUE"

    dns_records {
      type = "A"
      ttl  = 10
    }
  }

  # ECS reports the health of each task.
  health_check_custom_config {}

  tags = { Service = each.key }
}
