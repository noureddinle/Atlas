module "events" {
  source = "../../modules/events"

  name_prefix    = local.name_prefix
  aws_account_id = var.aws_account_id
  webhook_queue  = var.webhook_queue
}
