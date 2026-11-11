resource "google_kms_crypto_key_iam_member" "user" {
  for_each = var.key_users

  crypto_key_id = google_kms_crypto_key.field_encryption.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = each.value
}
