output "task_definition_arn" {
  description = "Exact task definition revision to run."
  value       = aws_ecs_task_definition.this.arn
}

output "container_name" {
  description = "Container whose exit code decides whether the migration succeeded."
  value       = "migrations"
}
