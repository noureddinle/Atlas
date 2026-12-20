output "repository_urls" {
  description = "ECR repository to push each image to."
  value       = module.registry.repository_urls
}

output "secret_arns" {
  description = "Secrets that need a value before the services that read them are enabled."
  value       = module.secrets.secret_arns
}

output "github_role_arns" {
  description = "Roles for GitHub Actions workflows."
  value       = module.identity.github_role_arns
}

output "application_key_alias" {
  description = "KMS key that encrypts application data keys."
  value       = module.kms.key_alias
}

output "files_bucket_name" {
  description = "S3 bucket for application files."
  value       = module.storage.bucket_name
}

output "events" {
  description = "Topic and queue that carry domain events."
  value = {
    topic_arn         = module.events.topic_arn
    webhook_queue_url = module.events.webhook_queue.url
  }
}

output "database" {
  description = "Connection details for DATABASE_URL, and the secret that holds the administrator login."
  value = one([
    for database in module.database : {
      address           = database.address
      port              = database.port
      name              = database.database_name
      url_parameters    = "sslmode=verify-full&sslrootcert=${database.client_tls.ca_path}"
      master_secret_arn = database.master_secret_arn
    }
  ])
}

output "redis" {
  description = "Connection details for REDIS_URL."
  value       = one([for redis in module.redis : { address = redis.primary_endpoint, port = redis.port }])
}

output "migration_task" {
  description = "Arguments of `aws ecs run-task` for a database migration. See terraform/README.md."
  value = one([
    for migrations in module.migrations : {
      cluster         = module.cluster.cluster.name
      task_definition = migrations.task_definition_arn
      container_name  = migrations.container_name
      log_group       = local.log_groups["migrations"].name
      network_configuration = jsonencode({
        awsvpcConfiguration = {
          subnets        = local.service_networks["migrations"].subnet_ids
          securityGroups = [local.service_networks["migrations"].security_group_id]
          assignPublicIp = "DISABLED"
        }
      })
    }
  ])
}

output "operator_shell" {
  description = "Network settings of an AWS CloudShell VPC environment that can reach the database."
  value = {
    vpc_id            = module.network.vpc_id
    subnet_ids        = local.service_networks["migrations"].subnet_ids
    security_group_id = local.service_networks["migrations"].security_group_id
  }
}

output "outbound_ips" {
  description = "Fixed addresses of outbound traffic, for provider allowlists."
  value       = values(module.network.nat_public_ips)
}

output "public_load_balancer" {
  description = "Target for public host names when DNS is hosted outside Route 53."
  value       = one([for edge in module.public_edge : edge.alias.dns_name])
}

output "name_servers" {
  description = "Name servers to set at the registrar when this environment creates the hosted zone."
  value       = flatten([for dns in module.public_dns : dns.name_servers])
}

output "email_dns_records" {
  description = "SES verification records. Publish them by hand when the sending domain is outside the managed zone."
  value       = local.ses_records
}

output "alerts_topic_arn" {
  description = "SNS topic that receives alarms."
  value       = one(module.monitoring[*].alerts_topic_arn)
}
