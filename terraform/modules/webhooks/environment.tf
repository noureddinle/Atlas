locals {
  managed_environment = {
    NODE_ENV                = "production"
    PORT                    = tostring(var.container_port)
    AWS_REGION              = var.aws_region
    CRYPTO_KEY_PROVIDER     = "aws-kms"
    AWS_KMS_KEY_ARN         = var.kms_key_arn
    EVENT_QUEUE_URL         = var.events_queue.url
    JOB_QUEUE_DATABASE_ROLE = var.job_queue_database_role
  }

  environment = {
    for name, value in merge(var.extra_environment, local.managed_environment) :
    name => value if value != null
  }
}
