resource "google_cloud_run_v2_worker_pool" "worker" {
  project             = var.project_id
  location            = var.region
  name                = var.name
  labels              = local.labels
  deletion_protection = var.deletion_protection

  scaling {
    scaling_mode          = "MANUAL"
    manual_instance_count = var.capacity.instance_count
  }

  template {
    labels          = local.labels
    service_account = var.service_account.email

    vpc_access {
      egress = var.vpc.egress

      network_interfaces {
        network    = var.vpc.network_id
        subnetwork = var.vpc.subnet_id
      }
    }

    containers {
      name  = "worker"
      image = var.image

      resources {
        limits = {
          cpu    = tostring(var.capacity.cpu)
          memory = "${var.capacity.memory_mib}Mi"
        }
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
    }
  }

  instance_splits {
    type    = "INSTANCE_SPLIT_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [google_project_iam_member.cloud_sql_client]
}
