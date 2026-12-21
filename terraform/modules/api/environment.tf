locals {
  managed_environment = {
    NODE_ENV                     = "production"
    PORT                         = tostring(var.container_port)
    AWS_REGION                   = var.aws_region
    CRYPTO_KEY_PROVIDER          = "aws-kms"
    AWS_KMS_KEY_ARN              = var.kms_key_arn
    S3_BUCKET                    = var.files_bucket_name
    WEB_ORIGIN                   = var.settings.web_origin
    API_PUBLIC_ORIGIN            = var.settings.api_public_origin
    CHECKOUT_PUBLIC_BASE_URL     = var.settings.checkout_public_base_url
    PAYMENT_LINK_PUBLIC_BASE_URL = var.settings.payment_link_public_base_url
    PAYMENT_LINK_SUCCESS_URL     = var.settings.payment_link_success_url
    PAYMENT_LINK_CANCEL_URL      = var.settings.payment_link_cancel_url
    AI_SERVICE_URL               = var.settings.chat_url
    EMAIL_FROM                   = var.settings.email_from
    JOB_QUEUE_DATABASE_ROLE      = var.settings.job_queue_database_role

    # Only the load balancer may supply the client address.
    API_TRUSTED_PROXIES = join(",", var.settings.trusted_proxy_cidrs)
    # Must outlast the load balancer's idle timeout, or it reuses connections the API just closed.
    API_KEEP_ALIVE_TIMEOUT_MS = "120000"

    INTELLIGENCE_SERVICE_URL     = try(var.settings.documents.url, null)
    INTELLIGENCE_EMBEDDING_MODEL = try(var.settings.documents.embedding_model, null)

    VERIFICATION_PROVIDER = var.settings.verification == null ? "disabled" : "vove"
    VOVE_ENVIRONMENT      = try(var.settings.verification.environment, null)
    VOVE_PUBLIC_KEY       = try(var.settings.verification.public_key, null)
    VOVE_KYB_FLOW_ID      = try(var.settings.verification.kyb_flow_id, null)
    VOVE_KYC_FLOW_ID      = try(var.settings.verification.kyc_flow_id, null)
  }

  environment = {
    for name, value in merge(var.extra_environment, local.managed_environment) :
    name => value if value != null
  }
}
