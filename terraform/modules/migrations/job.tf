resource "google_cloud_run_v2_job" "migrations" {
  project             = var.project_id
  location            = var.region
  name                = var.name
  labels              = local.labels
  deletion_protection = var.deletion_protection

  template {
    labels      = local.labels
    task_count  = 1
    parallelism = 1

    template {
      execution_environment = "EXECUTION_ENVIRONMENT_GEN2"
      service_account       = var.service_account.email
      timeout               = "${var.task_timeout_seconds}s"
      max_retries           = var.max_retries

      vpc_access {
        egress = var.vpc.egress

        network_interfaces {
          network    = var.vpc.network_id
          subnetwork = var.vpc.subnet_id
        }
      }

      containers {
        name       = "migrations"
        image      = var.image
        command    = ["node"]
        args       = ["dist/cli/migrate-job.js"]
        depends_on = ["cloud-sql-proxy"]

        resources {
          limits = {
            cpu    = tostring(var.resources.cpu)
            memory = "${var.resources.memory_mib}Mi"
          }
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = var.database_secret.secret
              version = var.database_secret.version
            }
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
      }
    }
  }

  depends_on = [google_project_iam_member.cloud_sql_client]
}
