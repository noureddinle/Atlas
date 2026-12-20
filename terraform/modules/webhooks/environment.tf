locals {
  managed_environment = {
    NODE_ENV                = "production"
    PORT                    = tostring(var.container_port)
    JOB_QUEUE_DATABASE_ROLE = var.job_queue_database_role
  }

  environment = {
    for name, value in merge(var.extra_environment, var.adapter_environment, local.managed_environment) :
    name => value if value != null
  }
}
