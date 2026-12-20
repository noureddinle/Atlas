output "primary_endpoint" {
  description = "Private host name of the primary node, for the rediss:// URL."
  value       = aws_elasticache_replication_group.this.primary_endpoint_address
}

output "port" {
  description = "Port of the cache."
  value       = local.port
}

output "node_ids" {
  description = "Cache node IDs, used by alarms."
  # Built from the configuration because the provider only reports them after creation.
  value = [for index in range(var.node_count) : format("%s-redis-%03d", var.name_prefix, index + 1)]
}
