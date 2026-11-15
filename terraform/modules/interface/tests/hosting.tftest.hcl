mock_provider "google" {
  override_during = plan
}

variables {
  project_id = "checkout-test"
  location   = "europe-west1"
  name       = "checkout-test-interface"
  publishers = {
    release = "serviceAccount:frontend-release@checkout-test.iam.gserviceaccount.com"
  }
}

run "public_assets_with_scoped_publication" {
  command = plan
  assert {
    condition = (
      google_storage_bucket.site.uniform_bucket_level_access &&
      google_storage_bucket.site.versioning[0].enabled &&
      !google_storage_bucket.site.force_destroy &&
      google_storage_bucket.site.website[0].main_page_suffix == "index.html" &&
      google_storage_bucket.site.website[0].not_found_page == "404.html"
    )
    error_message = "The public static bucket must preserve versions, require explicit deletion and support Astro index/404 documents."
  }
  assert {
    condition = (
      google_storage_bucket_iam_member.public_reader.member == "allUsers" &&
      google_storage_bucket_iam_member.public_reader.role == "roles/storage.objectViewer" &&
      google_storage_bucket_iam_member.publisher["release"].role == "roles/storage.objectAdmin" &&
      google_storage_bucket_iam_member.publisher["release"].bucket == google_storage_bucket.site.name
    )
    error_message = "Public access must be read-only and publication scoped to this bucket."
  }
}

run "reject_public_publisher" {
  command = plan
  variables {
    publishers = { release = "allUsers" }
  }
  expect_failures = [var.publishers]
}

run "reject_dotted_bucket_name" {
  command = plan
  variables {
    name = "example.com"
  }
  expect_failures = [var.name]
}
