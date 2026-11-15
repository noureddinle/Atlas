output "origins" {
  value = module.edge.origins
}

output "dns_records" {
  value = module.edge.dns_records
}

output "frontend" {
  value = module.edge.frontend
}

output "interface_bucket" {
  value = module.interface.bucket
}

output "web_service" {
  value = module.web.service
}
