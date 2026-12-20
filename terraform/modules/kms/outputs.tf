output "key_arn" {
  description = "ARN of the application encryption key."
  value       = aws_kms_key.application.arn
}

output "key_alias" {
  description = "Alias of the application encryption key."
  value       = aws_kms_alias.application.name
}
