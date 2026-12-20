output "state_bucket_name" {
  description = "Bucket to set as `bucket` in each environment's backend.hcl."
  value       = aws_s3_bucket.state.id
}

output "state_bucket_region" {
  description = "Region to set as `region` in each environment's backend.hcl."
  value       = var.aws_region
}

output "state_keys" {
  description = "State object key of each root configuration."
  value = {
    bootstrap = "bootstrap/terraform.tfstate"
    dev       = "environments/dev/terraform.tfstate"
  }
}
