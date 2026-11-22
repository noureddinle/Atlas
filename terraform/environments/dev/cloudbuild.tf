resource "google_project_iam_member" "build_logs" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = module.identity.accounts.build.member

  depends_on = [
    google_project_service.required["logging.googleapis.com"],
  ]
}

resource "google_storage_bucket" "build_source" {
  project       = var.project_id
  name          = "${var.project_id}-${var.name_prefix}-build-source"
  location      = upper(var.region)
  storage_class = "STANDARD"
  force_destroy = false

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  lifecycle_rule {
    action {
      type = "Delete"
    }

    condition {
      age = 7
    }
  }

  labels = {
    application = "atlas"
    environment = "dev"
    managed_by  = "terraform"
    purpose     = "build-source"
  }

  depends_on = [
    google_project_service.required["storage.googleapis.com"],
  ]
}

resource "google_storage_bucket_iam_member" "build_source_reader" {
  bucket = google_storage_bucket.build_source.name
  role   = "roles/storage.objectViewer"
  member = module.identity.accounts.build.member
}

resource "google_project_iam_member" "build_submitter" {
  for_each = toset([
    "roles/cloudbuild.builds.editor",
    "roles/logging.viewer",
    "roles/serviceusage.serviceUsageConsumer",
  ])

  project = var.project_id
  role    = each.value
  member  = var.release_iam_member

  depends_on = [
    google_project_service.required["cloudbuild.googleapis.com"],
    google_project_service.required["logging.googleapis.com"],
  ]
}

resource "google_service_account_iam_member" "build_submitter" {
  service_account_id = module.identity.accounts.build.id
  role               = "roles/iam.serviceAccountUser"
  member             = var.release_iam_member
}

resource "google_storage_bucket_iam_member" "build_source_submitter" {
  for_each = toset([
    "roles/storage.legacyBucketReader",
    "roles/storage.objectCreator",
  ])

  bucket = google_storage_bucket.build_source.name
  role   = each.value
  member = var.release_iam_member
}