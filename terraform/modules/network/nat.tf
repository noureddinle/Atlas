resource "google_compute_router" "egress" {
  count = var.nat_enabled ? 1 : 0

  project = var.project_id
  region  = var.region
  name    = "${var.name}-egress"
  network = google_compute_network.main.id
}

resource "google_compute_router_nat" "egress" {
  count = var.nat_enabled ? 1 : 0

  project                            = var.project_id
  region                             = var.region
  name                               = "${var.name}-egress"
  router                             = google_compute_router.egress[0].name
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"

  dynamic "subnetwork" {
    for_each = google_compute_subnetwork.workload

    content {
      name                    = subnetwork.value.self_link
      source_ip_ranges_to_nat = ["PRIMARY_IP_RANGE"]
    }
  }

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}
