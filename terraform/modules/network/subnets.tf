resource "google_compute_subnetwork" "workload" {
  for_each = local.workload_subnets

  project                  = var.project_id
  region                   = var.region
  name                     = each.value.name
  description              = "${each.key} workload subnet managed by Terraform."
  network                  = google_compute_network.main.id
  ip_cidr_range            = each.value.cidr
  stack_type               = "IPV4_ONLY"
  private_ip_google_access = true
}
