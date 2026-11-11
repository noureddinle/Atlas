output "secrets" {
  description = "Secret identifiers keyed by logical name, ready after access grants. Contains no payloads or version selections."
  value = {
    for key, secret in google_secret_manager_secret.main : key => {
      id         = secret.id
      secret_id  = secret.secret_id
      project_id = var.project_id
    }
  }

  depends_on = [
    google_secret_manager_secret_iam_member.reader,
    google_secret_manager_secret_iam_member.publisher,
  ]
}
