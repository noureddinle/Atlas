resource "google_storage_bucket" "site" {
  project                     = var.project_id
  name                        = var.name
  location                    = upper(var.location)
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "inherited"
  force_destroy               = false
  labels                      = merge(var.labels, { managed_by = "terraform" })

  website {
    main_page_suffix = "index.html"
    not_found_page   = "404.html"
  }
  versioning {
    enabled = true
  }
  lifecycle {
    prevent_destroy = true
  }
}
