output "bucket_name" {
  description = "Name of the application file bucket."
  value       = aws_s3_bucket.files.id
}

output "bucket_arn" {
  description = "ARN of the application file bucket."
  value       = aws_s3_bucket.files.arn
}
