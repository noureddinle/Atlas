output "accounts" {
  description = "Service accounts keyed by workload: email for runtime attachment, member for IAM grants, and identifiers for management."
  value = {
    for workload, account in google_service_account.workload : workload => {
      id        = account.id
      email     = account.email
      member    = account.member
      unique_id = account.unique_id
    }
  }
}
