output "instance" {
  description = "Private primary endpoint and instance identifiers. Contains no credentials. Use the returned port for TLS."
  value = {
    id            = google_redis_instance.main.id
    name          = google_redis_instance.main.name
    project_id    = var.project_id
    region        = google_redis_instance.main.region
    host          = google_redis_instance.main.host
    port          = google_redis_instance.main.port
    scheme        = "rediss"
    tier          = google_redis_instance.main.tier
    redis_version = google_redis_instance.main.redis_version
  }
}

output "tls_ca_bundle" {
  description = "PEM bundle of all instance CA certificates, including overlapping certificates during CA rotation."
  value = join("\n", [
    for certificate in google_redis_instance.main.server_ca_certs : trimspace(certificate.cert)
  ])
}

output "auth_string" {
  description = "Generated Redis AUTH credential for Secret Manager provisioning. The Google provider also stores it in Terraform state."
  value       = google_redis_instance.main.auth_string
  sensitive   = true
}
