output "network" {
  description = "VPC identifiers for workload configuration and firewall rules."
  value = {
    id        = google_compute_network.main.id
    name      = google_compute_network.main.name
    self_link = google_compute_network.main.self_link
  }
}

output "subnets" {
  description = "Subnets keyed by cloud_run and inference, ready after optional Cloud NAT creation."
  value = {
    for key, subnet in google_compute_subnetwork.workload : key => {
      id            = subnet.id
      name          = subnet.name
      self_link     = subnet.self_link
      region        = subnet.region
      ip_cidr_range = subnet.ip_cidr_range
    }
  }

  depends_on = [google_compute_router_nat.egress]
}

output "private_services_access" {
  description = "Ready private services connection; use network_id for Cloud SQL and PRIVATE_SERVICE_ACCESS Redis."
  value = {
    network_id          = google_compute_network.main.id
    connection_id       = google_service_networking_connection.private_services.id
    reserved_range_name = google_compute_global_address.private_services.name
    ip_cidr_range       = var.private_services_cidr
  }

  depends_on = [google_service_networking_connection.private_services]
}

output "nat" {
  description = "Cloud NAT identifiers, or null when NAT is disabled. Automatically allocated public IPs are not fixed."
  value = var.nat_enabled ? {
    router_id = google_compute_router.egress[0].id
    id        = google_compute_router_nat.egress[0].id
  } : null
}
