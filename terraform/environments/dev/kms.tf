module "kms" {
  source = "../../modules/kms"

  name_prefix    = local.name_prefix
  aws_account_id = var.aws_account_id
}
