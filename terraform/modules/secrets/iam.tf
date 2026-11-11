locals {
  readers = merge({}, [
    for secret_key, secret in var.secrets : {
      for workload, member in secret.readers : "${secret_key}/${workload}" => {
        secret_key = secret_key
        member     = member
      }
    }
  ]...)

  publishers = merge({}, [
    for secret_key, secret in var.secrets : {
      for workload, member in secret.publishers : "${secret_key}/${workload}" => {
        secret_key = secret_key
        member     = member
      }
    }
  ]...)
}

resource "google_secret_manager_secret_iam_member" "reader" {
  for_each = local.readers

  project   = var.project_id
  secret_id = google_secret_manager_secret.main[each.value.secret_key].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = each.value.member
}

resource "google_secret_manager_secret_iam_member" "publisher" {
  for_each = local.publishers

  project   = var.project_id
  secret_id = google_secret_manager_secret.main[each.value.secret_key].secret_id
  role      = "roles/secretmanager.secretVersionAdder"
  member    = each.value.member
}
