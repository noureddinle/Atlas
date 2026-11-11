output "pool" {
  description = "Worker pool resource metadata. Successful provisioning does not establish runtime readiness; verify the Worker ready log."
  value = {
    id                    = google_cloud_run_v2_worker_pool.worker.id
    name                  = google_cloud_run_v2_worker_pool.worker.name
    region                = google_cloud_run_v2_worker_pool.worker.location
    service_account_email = var.service_account.email
  }
}
