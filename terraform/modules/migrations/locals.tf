locals {
  labels             = merge(var.labels, { managed_by = "terraform" })
  cloud_sql_instance = try(split(":", var.cloud_sql.connection_name)[2], "")

  cloud_sql_proxy_args = [
    "--private-ip",
    "--address=127.0.0.1",
    "--port=5432",
    "--structured-logs",
    "--health-check",
    "--http-address=0.0.0.0",
    "--http-port=9090",
    "--quitquitquit",
    "--admin-port=9091",
    "--exit-zero-on-sigterm",
    "--max-sigterm-delay=5s",
    var.cloud_sql.connection_name,
  ]
}
