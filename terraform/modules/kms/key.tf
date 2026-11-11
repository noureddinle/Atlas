resource "google_kms_crypto_key" "field_encryption" {
  name     = var.key_id
  key_ring = google_kms_key_ring.main.id
  purpose  = "ENCRYPT_DECRYPT"

  rotation_period            = format("%ds", var.rotation_period_days * 24 * 60 * 60)
  destroy_scheduled_duration = "2592000s"
  labels                     = merge(var.labels, { managed_by = "terraform" })

  version_template {
    algorithm        = "GOOGLE_SYMMETRIC_ENCRYPTION"
    protection_level = "SOFTWARE"
  }

  lifecycle {
    prevent_destroy = true
  }
}
