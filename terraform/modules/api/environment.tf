locals {
  labels = merge(var.labels, { managed_by = "terraform" })

  optional_environment = {
    REDIS_TLS_SERVERNAME     = var.redis_tls.servername
    PAYMENT_LINK_SUCCESS_URL = var.configuration.payment_link_success_url
    PAYMENT_LINK_CANCEL_URL  = var.configuration.payment_link_cancel_url
  }

  environment = merge({
    NODE_ENV                     = "production"
    LOG_LEVEL                    = var.log_level
    CRYPTO_KEY_PROVIDER          = "gcp-kms"
    GCP_KMS_KEY_NAME             = var.kms_key_name
    AI_SERVICE_URL               = var.configuration.assistant_url
    WEB_ORIGIN                   = var.configuration.web_origin
    EMAIL_FROM                   = var.configuration.email_from
    CHECKOUT_PUBLIC_BASE_URL     = var.configuration.checkout_public_base_url
    API_PUBLIC_ORIGIN            = var.configuration.api_public_origin
    PAYMENT_LINK_PUBLIC_BASE_URL = var.configuration.payment_link_public_base_url
    REDIS_TLS_CA                 = var.redis_tls.ca_bundle
    }, {
    for name, value in local.optional_environment : name => value if value != null
  })

  cloud_sql_instance = try(split(":", var.cloud_sql.connection_name)[2], "")

  cloud_sql_proxy_args = [
    "--private-ip",
    "--address=127.0.0.1",
    "--port=5432",
    "--lazy-refresh",
    "--health-check",
    "--http-address=0.0.0.0",
    "--http-port=9090",
    "--structured-logs",
    "--exit-zero-on-sigterm",
    "--max-sigterm-delay=5s",
    var.cloud_sql.connection_name,
  ]
}
