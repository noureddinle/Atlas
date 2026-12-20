data "aws_iam_policy_document" "runtime" {
  statement {
    sid       = "EncryptAndDecryptFields"
    actions   = ["kms:Decrypt", "kms:Encrypt"]
    resources = [var.kms_key_arn]
  }

  # Presigned URLs carry the permissions of this role. The worker performs deletions.
  statement {
    sid       = "PresignFiles"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${var.files_bucket_arn}/*"]
  }

  # Without it, S3 answers 403 instead of 404 for a missing file.
  statement {
    sid       = "DetectMissingFiles"
    actions   = ["s3:ListBucket"]
    resources = [var.files_bucket_arn]
  }
}

resource "aws_iam_role_policy" "runtime" {
  name   = "runtime"
  role   = var.roles.task_name
  policy = data.aws_iam_policy_document.runtime.json
}
