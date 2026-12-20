output "repository_urls" {
  description = "Image repository URL of each workload."
  value       = { for name, repository in aws_ecr_repository.this : name => repository.repository_url }
}

output "repository_arns" {
  description = "Image repository ARN of each workload."
  value       = { for name, repository in aws_ecr_repository.this : name => repository.arn }
}
