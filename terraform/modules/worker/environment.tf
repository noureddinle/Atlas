locals {
  labels = merge(var.labels, { managed_by = "terraform" })

  environment = merge(
    {
      NODE_ENV            = "production"
      LOG_LEVEL           = var.log_level
      CRYPTO_KEY_PROVIDER = "gcp-kms"
      GCP_KMS_KEY_NAME    = var.kms_key_name
      AI_SERVICE_URL      = var.configuration.chat_url
      WEB_ORIGIN          = var.configuration.web_origin
    },
    var.event_bus == null ? {} : {
      EVENT_BUS_PROJECT_ID = var.event_bus.project_id
      EVENT_BUS_TOPIC      = var.event_bus.topic
    },
  )

  cloud_sql_instance = try(split(":", var.cloud_sql.connection_name)[2], "")

  cloud_sql_proxy_args = [
    "--private-ip",
    "--address=127.0.0.1",
    "--port=5432",
    "--structured-logs",
    "--exit-zero-on-sigterm",
    "--max-sigterm-delay=9s",
    var.cloud_sql.connection_name,
  ]
}
