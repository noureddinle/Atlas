module "storage" {
  source = "../../modules/storage"

  # Bucket names are global across AWS, so the account ID keeps this one unique.
  bucket_name          = "${local.name_prefix}-files-${var.aws_account_id}"
  cors_allowed_origins = var.application == null ? [] : [var.application.web_origin]
}
