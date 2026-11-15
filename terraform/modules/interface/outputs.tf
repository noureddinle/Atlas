output "bucket" {
  description = "Public static-site bucket for the HTTPS edge and explicit release uploads."
  value = {
    project_id = var.project_id
    name       = google_storage_bucket.site.name
    self_link  = google_storage_bucket.site.self_link
    location   = google_storage_bucket.site.location
  }
  depends_on = [google_storage_bucket_iam_member.public_reader, google_storage_bucket_iam_member.publisher]
}
