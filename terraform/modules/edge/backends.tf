locals {
  labels              = merge(var.labels, { managed_by = "terraform" })
  certificate_domains = sort(concat([var.domains.app, var.domains.interface], tolist(var.domains.interface_aliases)))
}

resource "google_compute_region_network_endpoint_group" "runtime" {
  for_each              = { web = var.cloud_run.web, api = var.cloud_run.api }
  project               = var.project_id
  region                = var.region
  name                  = "${var.name}-${each.key}"
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = each.value.name
  }
}

resource "google_compute_backend_service" "runtime" {
  for_each              = google_compute_region_network_endpoint_group.runtime
  project               = var.project_id
  name                  = "${var.name}-${each.key}"
  protocol              = "HTTP"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  enable_cdn            = false
  backend {
    group = each.value.self_link
  }
  log_config {
    enable = false
  }
  # Serverless NEGs do not use Compute health checks or backend timeout_sec.
  # Cloud Run owns request limits; API SSE retains its bounded 60-second lifetime.
}

resource "google_compute_backend_bucket" "interface" {
  project     = var.project_id
  name        = "${var.name}-interface"
  bucket_name = var.interface_bucket.name
  enable_cdn  = true
  cdn_policy {
    cache_mode       = "USE_ORIGIN_HEADERS"
    negative_caching = false
  }
}
