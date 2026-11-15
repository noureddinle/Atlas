resource "google_compute_url_map" "https" {
  project         = var.project_id
  name            = var.name
  default_service = google_compute_backend_bucket.interface.self_link

  host_rule {
    hosts        = [var.domains.app]
    path_matcher = "app"
  }
  path_matcher {
    name            = "app"
    default_service = google_compute_backend_service.runtime["web"].self_link
    path_rule {
      paths   = ["/v1", "/v1/*"]
      service = google_compute_backend_service.runtime["api"].self_link
    }
  }
  dynamic "host_rule" {
    for_each = length(var.domains.interface_aliases) > 0 ? [true] : []
    content {
      hosts        = sort(tolist(var.domains.interface_aliases))
      path_matcher = "interface-aliases"
    }
  }
  dynamic "path_matcher" {
    for_each = length(var.domains.interface_aliases) > 0 ? [true] : []
    content {
      name = "interface-aliases"
      default_url_redirect {
        host_redirect          = var.domains.interface
        redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
        strip_query            = false
      }
    }
  }
}

resource "google_compute_url_map" "http_redirect" {
  project = var.project_id
  name    = "${var.name}-redirect"
  default_url_redirect {
    host_redirect          = var.domains.interface
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
  host_rule {
    hosts        = [var.domains.app]
    path_matcher = "app-redirect"
  }
  path_matcher {
    name = "app-redirect"
    default_url_redirect {
      https_redirect         = true
      redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
      strip_query            = false
    }
  }
}
