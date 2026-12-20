resource "aws_route53_zone" "this" {
  count = var.zone.id == null ? 1 : 0

  name    = var.zone.name
  comment = length(var.zone.vpc_ids) == 0 ? "Public names" : "Private names"

  dynamic "vpc" {
    for_each = var.zone.vpc_ids

    content {
      vpc_id = vpc.value
    }
  }
}

locals {
  zone_id = var.zone.id != null ? var.zone.id : aws_route53_zone.this[0].zone_id
}
