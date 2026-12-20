# Wraps the data keys of application-level envelope encryption (packages/crypto). Losing this
# key makes every field encrypted by Atlas unreadable, including fields in database backups.
resource "aws_kms_key" "application" {
  description              = "Wraps ${var.name_prefix} application data keys"
  key_usage                = "ENCRYPT_DECRYPT"
  customer_master_key_spec = "SYMMETRIC_DEFAULT"
  enable_key_rotation      = true
  rotation_period_in_days  = var.rotation_period_days
  deletion_window_in_days  = var.deletion_window_days
  policy                   = data.aws_iam_policy_document.key.json

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_kms_alias" "application" {
  name          = "alias/${var.name_prefix}-application"
  target_key_id = aws_kms_key.application.key_id
}

# Delegates authorization to IAM. Each service module then grants its own task role only the
# operations that service performs.
data "aws_iam_policy_document" "key" {
  statement {
    sid       = "DelegateToAccountIam"
    actions   = ["kms:*"]
    resources = ["*"]

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${var.aws_account_id}:root"]
    }
  }
}
