resource "google_storage_bucket_iam_member" "public_reader" {
  bucket = google_storage_bucket.site.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

resource "google_storage_bucket_iam_member" "publisher" {
  for_each = var.publishers
  bucket   = google_storage_bucket.site.name
  role     = "roles/storage.objectAdmin"
  member   = each.value
}
