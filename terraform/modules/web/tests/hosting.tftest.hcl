mock_provider "google" {
  override_during = plan
}

variables {
  project_id = "checkout-test"
  region     = "europe-west1"
  name       = "checkout-web"
  image      = "europe-west1-docker.pkg.dev/checkout-test/apps/frontend@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  service_account = {
    email  = "checkout-web@checkout-test.iam.gserviceaccount.com"
    member = "serviceAccount:checkout-web@checkout-test.iam.gserviceaccount.com"
  }
  app_origin = "https://app.example.com"
  capacity   = { max_instances = 3 }
}

run "restricted_dashboard_runtime" {
  command = plan

  assert {
    condition = (
      google_cloud_run_v2_service.web.ingress == "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER" &&
      google_cloud_run_v2_service.web.invoker_iam_disabled &&
      google_cloud_run_v2_service.web.deletion_protection
    )
    error_message = "Browser traffic must enter through the load balancer with application authentication and deletion protection."
  }
  assert {
    condition = (
      google_cloud_run_v2_service.web.template[0].service_account == var.service_account.email &&
      google_cloud_run_v2_service.web.template[0].scaling[0].max_instance_count == 3 &&
      google_cloud_run_v2_service.web.template[0].scaling[0].min_instance_count == 0 &&
      google_cloud_run_v2_service.web.template[0].containers[0].startup_probe[0].http_get[0].path == "/health"
    )
    error_message = "Use the dedicated web identity, explicit capacity and process health endpoint."
  }
  assert {
    condition = {
      for env in google_cloud_run_v2_service.web.template[0].containers[0].env : env.name => env.value
      } == {
      NODE_ENV          = "production"
      HOSTNAME          = "0.0.0.0"
      APP_ORIGIN        = "https://app.example.com"
      API_PUBLIC_ORIGIN = "https://app.example.com"
    }
    error_message = "Web runtime must use the shared HTTPS origin and public configuration only."
  }
}

run "reject_mutable_image" {
  command = plan
  variables {
    image = "europe-west1-docker.pkg.dev/checkout-test/apps/frontend:latest"
  }
  expect_failures = [var.image]
}

run "reject_foreign_identity" {
  command = plan
  variables {
    service_account = {
      email  = "checkout-web@other-project.iam.gserviceaccount.com"
      member = "serviceAccount:checkout-web@other-project.iam.gserviceaccount.com"
    }
  }
  expect_failures = [var.service_account]
}

run "reject_invalid_capacity" {
  command = plan
  variables {
    capacity = { max_instances = 1, min_instances = 2 }
  }
  expect_failures = [var.capacity]
}

run "reject_non_origin_url" {
  command = plan
  variables {
    app_origin = "https://app.example.com/dashboard"
  }
  expect_failures = [var.app_origin]
}
