output "state_bucket_name" {
  description = "Bucket name used by the Terraform GCS backend."
  value       = google_storage_bucket.terraform_state.name
}

output "state_bucket_location" {
  description = "Location of the Terraform state bucket."
  value       = google_storage_bucket.terraform_state.location
}