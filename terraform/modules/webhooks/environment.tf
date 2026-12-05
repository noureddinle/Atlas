locals {
  labels = merge(var.labels, { managed_by = "terraform" })

  # Pub/Sub writes this audience into every push token, Cloud Run accepts it as
  # a custom audience, and the service checks it. It is a fixed value because the
  # service URL does not exist until the service does.
  push_audience = "${var.name}-push"

  environment = {
    NODE_ENV                    = "production"
    LOG_LEVEL                   = var.log_level
    CRYPTO_KEY_PROVIDER         = "gcp-kms"
    GCP_KMS_KEY_NAME            = var.kms_key_name
    PUBSUB_PUSH_AUTH            = "oidc"
    PUBSUB_PUSH_AUDIENCE        = local.push_audience
    PUBSUB_PUSH_SERVICE_ACCOUNT = var.push_service_account.email
  }

  cloud_sql_instance = try(split(":", var.cloud_sql.connection_name)[2], "")

  # CPU is never throttled here, so the proxy refreshes its certificates in the
  # background instead of lazily. The SIGTERM delay leaves the queue's eight
  # seconds to drain inside Cloud Run's ten-second shutdown window.
  cloud_sql_proxy_args = [
    "--private-ip",
    "--address=127.0.0.1",
    "--port=5432",
    "--health-check",
    "--http-address=0.0.0.0",
    "--http-port=9090",
    "--structured-logs",
    "--exit-zero-on-sigterm",
    "--max-sigterm-delay=9s",
    var.cloud_sql.connection_name,
  ]
}