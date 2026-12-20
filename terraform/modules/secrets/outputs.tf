output "secret_arns" {
  description = "ARN of each secret, available once its readers are authorized."
  value       = { for name, secret in aws_secretsmanager_secret.this : name => secret.arn }

  # Services must not start before their execution role can read the secrets.
  depends_on = [aws_iam_role_policy.read]
}
