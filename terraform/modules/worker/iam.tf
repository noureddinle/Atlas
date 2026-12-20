data "aws_iam_policy_document" "runtime" {
  statement {
    sid       = "EncryptAndDecryptFields"
    actions   = ["kms:Decrypt", "kms:Encrypt"]
    resources = [var.kms_key_arn]
  }

  statement {
    sid       = "ReadAndDeleteFiles"
    actions   = ["s3:DeleteObject", "s3:GetObject"]
    resources = ["${var.files_bucket_arn}/*"]
  }

  # Without it, S3 answers 403 instead of 404 for a missing file.
  statement {
    sid       = "DetectMissingFiles"
    actions   = ["s3:ListBucket"]
    resources = [var.files_bucket_arn]
  }

  statement {
    sid       = "PublishEvents"
    actions   = ["sns:Publish"]
    resources = [var.events_topic_arn]
  }
}

resource "aws_iam_role_policy" "runtime" {
  name   = "runtime"
  role   = var.roles.task_name
  policy = data.aws_iam_policy_document.runtime.json
}

# One sender address, through one identity and configuration set.
data "aws_iam_policy_document" "email" {
  count = var.email == null ? 0 : 1

  statement {
    sid       = "SendFromAtlasAddress"
    actions   = ["ses:SendEmail"]
    resources = [var.email.identity_arn, var.email.configuration_set_arn]

    condition {
      test     = "StringEquals"
      variable = "ses:FromAddress"
      values   = [var.email.from_address]
    }
  }
}

resource "aws_iam_role_policy" "email" {
  count = var.email == null ? 0 : 1

  name   = "send-email"
  role   = var.roles.task_name
  policy = data.aws_iam_policy_document.email[0].json
}
