locals {
  managed_environment = {
    NODE_ENV                = "production"
    AWS_REGION              = var.aws_region
    CRYPTO_KEY_PROVIDER     = "aws-kms"
    AWS_KMS_KEY_ARN         = var.kms_key_arn
    S3_BUCKET               = var.files_bucket_name
    EVENT_BUS_TOPIC         = var.events_topic_arn
    WEB_ORIGIN              = var.settings.web_origin
    AI_SERVICE_URL          = var.settings.chat_url
    JOB_QUEUE_DATABASE_ROLE = var.settings.job_queue_database_role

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
