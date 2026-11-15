output "origins" {
  description = "Canonical frontend origins; use app as WEB_ORIGIN and API_PUBLIC_ORIGIN in the API module."
  value = {
    app       = "https://${var.domains.app}"
    api       = "https://${var.domains.app}"
    interface = "https://${var.domains.interface}"
  }
}

output "dns_records" {
  description = "A records to publish at the authoritative DNS provider. DNS and certificate activation remain release gates."
  value = {
    for hostname in local.certificate_domains : hostname => {
      name    = "${hostname}."
      type    = "A"
      ttl     = 300
      records = [google_compute_global_address.edge.address]
    }
  }
}

output "frontend" {
  description = "HTTPS edge identifiers; resource creation does not prove that the managed certificate is active."
  value = {
    ip_address       = google_compute_global_address.edge.address
    url_map          = google_compute_url_map.https.name
    certificate_name = google_compute_managed_ssl_certificate.edge.name
  }
}
