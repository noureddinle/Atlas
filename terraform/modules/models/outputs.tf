output "service_names" {
  description = "ECS service name of each enabled model."
  value       = { for name, service in aws_ecs_service.this : name => service.name }
}
