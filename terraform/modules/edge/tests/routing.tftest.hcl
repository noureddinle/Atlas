mock_provider "google" {
  override_during = plan

  override_resource {
    target = google_compute_backend_service.runtime["web"]
    values = {
      self_link = "https://www.googleapis.com/compute/v1/projects/checkout-test/global/backendServices/checkout-edge-web"
    }
  }
  override_resource {
    target = google_compute_backend_service.runtime["api"]
    values = {
      self_link = "https://www.googleapis.com/compute/v1/projects/checkout-test/global/backendServices/checkout-edge-api"
    }
  }
}

variables {
  project_id = "checkout-test"
  region     = "europe-west1"
  name       = "checkout-edge"
  domains = {
    app               = "app.example.com"
    interface         = "example.com"
    interface_aliases = ["www.example.com"]
  }
  cloud_run = {
    web = { name = "checkout-web", region = "europe-west1" }
    api = { name = "checkout-api", region = "europe-west1" }
  }
  interface_bucket = { name = "checkout-test-interface", project_id = "checkout-test" }
}

run "same_origin_api_routing" {
  command = plan
  assert {
    condition = (
      output.origins.api == output.origins.app &&
      one([for rule in google_compute_url_map.https.host_rule : rule if rule.path_matcher == "app"]).hosts == toset(["app.example.com"]) &&
      one([for matcher in google_compute_url_map.https.path_matcher : matcher if matcher.name == "app"]).default_service == google_compute_backend_service.runtime["web"].self_link &&
      one(one([for matcher in google_compute_url_map.https.path_matcher : matcher if matcher.name == "app"]).path_rule).paths == toset(["/v1", "/v1/*"]) &&
      one(one([for matcher in google_compute_url_map.https.path_matcher : matcher if matcher.name == "app"]).path_rule).service == google_compute_backend_service.runtime["api"].self_link
    )
    error_message = "Only versioned API routes may reach Fastify on the app origin; internal routes must stay off this backend."
  }
  assert {
    condition = (
      alltrue([for backend in google_compute_backend_service.runtime : !backend.enable_cdn && !backend.log_config[0].enable]) &&
      google_compute_backend_bucket.interface.enable_cdn &&
      google_compute_backend_bucket.interface.cdn_policy[0].cache_mode == "USE_ORIGIN_HEADERS" &&
      !google_compute_backend_bucket.interface.cdn_policy[0].negative_caching
    )
    error_message = "Only public static assets may use CDN; runtime requests and capability paths must not add edge cache or access logs."
  }
  assert {
    condition = (
      google_compute_ssl_policy.edge.min_tls_version == "TLS_1_2" &&
      google_compute_url_map.http_redirect.default_url_redirect[0].https_redirect &&
      one([for matcher in google_compute_url_map.http_redirect.path_matcher : matcher if matcher.name == "app-redirect"]).default_url_redirect[0].https_redirect &&
      one([for matcher in google_compute_url_map.https.path_matcher : matcher if matcher.name == "interface-aliases"]).default_url_redirect[0].host_redirect == "example.com" &&
      toset(keys(output.dns_records)) == toset(["app.example.com", "example.com", "www.example.com"])
    )
    error_message = "Every hostname requires HTTPS and DNS; interface aliases must redirect to the canonical hostname."
  }
}

run "without_interface_aliases" {
  command = plan
  variables {
    domains = { app = "app.example.com", interface = "example.com" }
  }
  assert {
    condition     = length(google_compute_url_map.https.path_matcher) == 1 && length(output.dns_records) == 2
    error_message = "Optional aliases must not create a dangling redirect matcher."
  }
}

run "reject_shared_hostname" {
  command = plan
  variables {
    domains = { app = "example.com", interface = "example.com" }
  }
  expect_failures = [var.domains]
}

run "reject_cross_region_backend" {
  command = plan
  variables {
    cloud_run = {
      web = { name = "checkout-web", region = "europe-west1" }
      api = { name = "checkout-api", region = "us-central1" }
    }
  }
  expect_failures = [var.cloud_run]
}

run "reject_foreign_bucket" {
  command = plan
  variables {
    interface_bucket = { name = "checkout-test-interface", project_id = "other-project" }
  }
  expect_failures = [var.interface_bucket]
}
