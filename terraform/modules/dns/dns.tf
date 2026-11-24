resource "cloudflare_dns_record" "records" {
  for_each = var.records

  zone_id = var.zone_id
  name    = each.key
  type    = each.value.type
  content = one(each.value.records)
  ttl     = each.value.ttl
  proxied = false
}