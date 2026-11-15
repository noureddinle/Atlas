output "service" {
  description = "Web runtime reference for the edge module; the generated URL is restricted by ingress."
  value = {
    id                    = google_cloud_run_v2_service.web.id
    name                  = google_cloud_run_v2_service.web.name
    uri                   = google_cloud_run_v2_service.web.uri
    region                = google_cloud_run_v2_service.web.location
    service_account_email = var.service_account.email
    app_origin            = var.app_origin
  }
}
