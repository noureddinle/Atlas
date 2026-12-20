output "address" {
  description = "Private host name of the database."
  value       = aws_db_instance.this.address
}

output "port" {
  description = "Port of the database."
  value       = local.port
}

output "database_name" {
  description = "Name of the application database."
  value       = aws_db_instance.this.db_name
}

output "identifier" {
  description = "RDS instance identifier, used by alarms."
  value       = aws_db_instance.this.identifier
}

output "master_secret_arn" {
  description = "Secret that holds the administrator credentials. Used by operators only, never by a workload."
  value       = one(aws_db_instance.this.master_user_secret[*].secret_arn)
}

output "client_tls" {
  description = "How a Node.js client image obtains the certificate bundle named by sslrootcert in DATABASE_URL."
  value = {
    ca_directory     = local.ca_directory
    ca_path          = local.ca_path
    download_command = ["node", "-e", local.ca_download_script, local.ca_url, local.ca_path]
  }
}
