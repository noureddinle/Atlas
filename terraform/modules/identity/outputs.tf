output "task_roles" {
  description = "Runtime role of each workload."
  value       = { for name, role in aws_iam_role.task : name => { name = role.name, arn = role.arn } }
}

output "execution_role_names" {
  description = "Execution role name of each workload."
  value       = { for name, role in aws_iam_role.execution : name => role.name }
}

output "execution_role_arns" {
  description = "Execution role ARN of each workload, available once it can pull images and write logs."
  value       = { for name, role in aws_iam_role.execution : name => role.arn }

  depends_on = [aws_iam_role_policy.execution]
}

output "github_role_arns" {
  description = "Roles that GitHub Actions workflows can assume."
  value       = { for name, role in aws_iam_role.github : name => role.arn }
}
