locals {
  labels = merge(var.labels, { managed_by = "terraform" })
  environment = {
    NODE_ENV          = "production"
    HOSTNAME          = "0.0.0.0"
    APP_ORIGIN        = var.app_origin
    API_PUBLIC_ORIGIN = var.app_origin
  }
}

resource "google_cloud_run_v2_service" "web" {
  project              = var.project_id
  location             = var.region
  name                 = var.name
  labels               = local.labels
  ingress              = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
  invoker_iam_disabled = true
  deletion_protection  = var.deletion_protection

  template {
    labels                           = local.labels
    service_account                  = var.service_account.email
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    max_instance_request_concurrency = var.capacity.concurrency
    timeout                          = "${var.request_timeout_seconds}s"
    scaling {
      min_instance_count = var.capacity.min_instances
      max_instance_count = var.capacity.max_instances
    }
    containers {
      name  = "web"
      image = var.image
      ports {
        name           = "http1"
        container_port = 8080
      }
      resources {
        limits = {
          cpu    = tostring(var.capacity.cpu)
          memory = "${var.capacity.memory_mib}Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      dynamic "env" {
        for_each = local.environment
        content {
          name  = env.key
          value = env.value
        }
      }
      startup_probe {
        failure_threshold = 24
        period_seconds    = 10
        timeout_seconds   = 5
        http_get {
          path = "/health"
          port = 8080
        }
      }
      liveness_probe {
        failure_threshold = 3
        period_seconds    = 30
        timeout_seconds   = 5
        http_get {
          path = "/health"
          port = 8080
        }
      }
    }
  }
  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }
}
