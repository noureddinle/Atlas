output "key_ring_id" {
  description = "Full KMS key ring resource identifier."
  value       = google_kms_key_ring.main.id
}

output "key_name" {
  description = "Full CryptoKey resource name for GCP_KMS_KEY_NAME, ready after the key's usage grants. Contains no key material."
  value       = google_kms_crypto_key.field_encryption.id

  depends_on = [google_kms_crypto_key_iam_member.user]
}
