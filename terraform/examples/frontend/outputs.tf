output "origins" {
  value = module.edge.origins
}

output "dns_records" {
  value = module.edge.dns_records
}

output "frontend" {
  value = module.edge.frontend
}

output "landing_bucket" {
  value = module.landing.bucket
}

output "web_service" {
  value = module.web.service
}
