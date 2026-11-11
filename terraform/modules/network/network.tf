resource "google_compute_network" "main" {
  project                 = var.project_id
  name                    = var.name
  description             = "Application and inference network managed by Terraform."
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
  mtu                     = 1460

  lifecycle {
    precondition {
      condition     = local.ranges_are_private
      error_message = "All workload and private services ranges must fit entirely inside RFC 1918 address space."
    }

    precondition {
      condition     = local.ranges_are_disjoint
      error_message = "Cloud Run, inference and private services CIDRs must not overlap."
    }
  }
}
