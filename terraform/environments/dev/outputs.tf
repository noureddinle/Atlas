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