output "records" {
  description = "Managed Cloudflare DNS records, keyed by hostname."
  value = {
    for hostname, record in cloudflare_dns_record.records : hostname => {
      id      = record.id
      zone_id = record.zone_id
      name    = record.name
      type    = record.type
      content = record.content
      ttl     = record.ttl
      proxied = record.proxied
    }
  }
}