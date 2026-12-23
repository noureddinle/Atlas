locals {
  # Value of EMAIL_FROM, for example "Atlas <no-reply@example.com>".
  email_from = var.email == null ? null : (
    var.email.from_name == null ? var.email.from_address : "${var.email.from_name} <${var.email.from_address}>"
  )
}
