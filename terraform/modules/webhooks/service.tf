resource "google_cloud_run_v2_service" "webhooks" {
  project             = var.project_id
  location            = var.region
  name                = var.name
  labels              = local.labels
  deletion_protection = var.deletion_protection

  # Only Pub/Sub calls this service. Internal ingress admits push subscriptions
  # from the same project, and the push identity is the only invoker (iam.tf).
  ingress          = "INGRESS_TRAFFIC_INTERNAL_ONLY"
  custom_audiences = [local.push_audience]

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

    vpc_access {
      egress = var.vpc.egress

      network_interfaces {
        network    = var.vpc.network_id
        subnetwork = var.vpc.subnet_id
      }
    }

    containers {
      name       = "webhooks"
      image      = var.image
      depends_on = ["cloud-sql-proxy"]

      ports {
        name           = "http1"
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = tostring(var.capacity.cpu)
          memory = "${var.capacity.memory_mib}Mi"
        }
        # Queue workers and schedules run between requests: keep CPU allocated.
        cpu_idle          = false
        startup_cpu_boost = true
      }

      dynamic "env" {
        for_each = local.environment
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "env" {
        for_each = var.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value.secret
              version = env.value.version
            }
          }
        }
      }

      startup_probe {
        failure_threshold = 24
        period_seconds    = 10
        timeout_seconds   = 5

        http_get {
          path = "/health/ready"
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

    containers {
      name  = "cloud-sql-proxy"
      image = var.cloud_sql.proxy_image
      args  = local.cloud_sql_proxy_args

      resources {
        limits = {
          cpu    = "1"
          memory = "256Mi"
        }
        cpu_idle          = false
        startup_cpu_boost = true
      }

      startup_probe {
        failure_threshold = 24
        period_seconds    = 10
        timeout_seconds   = 5

        http_get {
          path = "/readiness"
          port = 9090
        }
      }

      liveness_probe {
        failure_threshold = 3
        period_seconds    = 30
        timeout_seconds   = 5

        http_get {
          path = "/liveness"
          port = 9090
        }
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [google_project_iam_member.cloud_sql_client]
}