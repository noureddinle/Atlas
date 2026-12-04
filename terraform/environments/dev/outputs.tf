output "network" {
  description = "Network identifiers for the next workload deployment stages."
  value       = module.network.network
}

output "subnets" {
  description = "Prepared workload subnet references; no compute workloads are created."
  value       = module.network.subnets
}

output "private_services_access" {
  description = "Private managed-service connectivity for SQL and future Redis."
  value       = module.network.private_services_access
}

output "database_instance" {
  description = "Private Cloud SQL identifiers; contains no database credentials."
  value       = module.database.instance
}

output "database" {
  description = "Application database reference. Its schema is installed by the migration release."
  value       = module.database.database
}

output "service_accounts" {
  description = "Workload identities for runtime attachment and scoped grants."
  value       = module.identity.accounts
}

output "secrets" {
  description = "Secret identifiers and metadata, without secret values."
  value       = module.secrets.secrets
}

output "artifact_registry" {
  description = "Repository identifiers, Docker hostname and image prefix."
  value       = module.artifact_registry.repository
}

output "cloudbuild" {
  description = "Non-secret connection details for manually submitting image builds."

  value = {
    project_id         = var.project_id
    region             = var.region
    service_account    = module.identity.accounts.build.id
    image_prefix       = module.artifact_registry.repository.image_prefix
    source_staging_dir = "gs://${google_storage_bucket.build_source.name}/source"
  }

  depends_on = [
    google_project_service.required["cloudbuild.googleapis.com"],
    google_project_iam_member.build_logs,
    google_project_iam_member.build_submitter,
    google_service_account_iam_member.build_submitter,
    google_storage_bucket_iam_member.build_source_reader,
    google_storage_bucket_iam_member.build_source_submitter,
  ]
}

output "event_bus" {
  description = "Event bus topic for the worker's EVENT_BUS_TOPIC."
  value       = module.events.topic
}