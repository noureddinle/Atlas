# KMS module

Creates a regional key ring and one software-backed symmetric CryptoKey for the
application's field encryption. The API and worker use this shared key to wrap
and unwrap data encryption keys through the existing `GcpKmsKeyProvider`.

## Responsibilities

| File           | Role                                                                |
| -------------- | ------------------------------------------------------------------- |
| `versions.tf`  | Terraform and Google provider requirements.                         |
| `variables.tf` | Validated identity, key naming, rotation and key-user inputs.       |
| `key_ring.tf`  | Regional key ring with an environment-specific name.                |
| `key.tf`       | Symmetric encryption key, rotation schedule and lifecycle settings. |
| `iam.tf`       | Additive encrypt/decrypt grants on this CryptoKey.                  |
| `outputs.tf`   | Key ring ID and runtime-ready full CryptoKey resource name.         |

Provider configuration, API activation and state belong to the environment root.
Enable `cloudkms.googleapis.com` before creating this module's resources. This
key is used by the application encryption provider; managed-service disk
encryption has its own key and service-agent integration if configured later.

## Environment composition

Example for a future `environments/dev/` root that already declares its provider,
`project_id` and `region` variables, and `module.identity`:

```hcl
resource "google_project_service" "kms" {
  project            = var.project_id
  service            = "cloudkms.googleapis.com"
  disable_on_destroy = false
}

module "kms" {
  source = "../../modules/kms"

  project_id = var.project_id
  region     = var.region
  name       = "atlas-dev"

  key_users = {
    api    = module.identity.accounts.api.member
    worker = module.identity.accounts.worker.member
  }

  labels = {
    environment = "dev"
  }

  depends_on = [google_project_service.kms]
}
```

Keep API activation in one state per project. The key ring normally shares the
application's region. Region, project and key names are part of the persistent
key identity; choose them before storing encrypted production data.

The default short key ID is `field-encryption`. The module exports its full
resource name through `module.kms.key_name`, for example:

```text
projects/PROJECT/locations/REGION/keyRings/atlas-dev/cryptoKeys/field-encryption
```

Configure both API and worker deployments with:

```hcl
CRYPTO_KEY_PROVIDER = "gcp-kms"
GCP_KMS_KEY_NAME    = module.kms.key_name
```

These are runtime environment entries to pass through their deployment modules.
The key name is an identifier, not a credential or a CryptoKeyVersion path.
Google client libraries authenticate with the workload's attached identity.
Key material is generated and held inside KMS, and is not exported by Terraform.

## Permissions and dependencies

Each `key_users` entry receives `roles/cloudkms.cryptoKeyEncrypterDecrypter` on
this CryptoKey. That role supports the provider's `encrypt` and `decrypt` calls.
It does not grant key administration or permission to disable or destroy key
versions. The example grants it to API and worker identities; the chat,
model and migration identities receive no grant from that configuration.

Use stable workload names as the map keys. Service-account member strings can
remain unknown until the identity module creates the accounts; Terraform can
still determine the IAM resource addresses from the map keys. Keep each member
unique to avoid managing the same grant through multiple resources.

Grants use `google_kms_crypto_key_iam_member`, so this module adds individual
members without replacing other members of the role or the key's whole policy.
Manage each grant in one state. The full `key_name` output waits for all usage
grants, allowing dependent deployments to start after those grants are applied.
IAM propagation can still require normal startup retries and live validation.

## Encryption and rotation

`FieldEncryptor` encrypts sensitive fields locally using AES-256-GCM data keys.
`GcpKmsKeyProvider` uses KMS to wrap those data keys and binds the encryption
context as authenticated data. This module's `ENCRYPT_DECRYPT` purpose and
`GOOGLE_SYMMETRIC_ENCRYPTION` algorithm match those existing SDK calls. The
module provisions an initial key version through the normal CryptoKey creation
flow; workloads can use the key once it and their grants are ready.

Automatic rotation defaults to 90 days. `rotation_period_days` accepts whole
days in the Cloud KMS supported range of 1-36,500. Each rotation creates a new
primary version under the same CryptoKey name. Future data-key wraps use that
primary; the application's bounded data-key cache may continue reusing a
previously wrapped data key until its lease expires.

Rotation does not rewrite database ciphertext or disable old versions. Keep
versions needed by persisted ciphertext and retained backups enabled. Ordinary
version rotation needs no application configuration change because the full
CryptoKey name stays the same. The current `needsReEncryption` check compares
key names and does not identify KMS version rotations.

Moving to a different CryptoKey, key ring, project or region is a separate data
migration. The configured runtime provider currently permits its configured key
name only. Although `GcpKmsKeyProvider` supports `legacyKeyNames`, that option is
not exposed by the shared runtime configuration factory. Plan legacy-key access
and re-encryption before changing `GCP_KMS_KEY_NAME`. Existing locally encrypted
development data also requires an explicit migration before a KMS-only runtime
can read it.

## Lifecycle

The key ring and CryptoKey use `prevent_destroy = true`. Terraform rejects their
destruction or replacement while the resource blocks remain configured. Removing
those blocks removes the guards. Cloud KMS keeps cryptographic material in key
versions; destroying a version removes that material and prevents it from
decrypting data. Resource cleanup and key-material destruction require an
explicit lifecycle plan.

The key sets a 30-day scheduled-destruction duration for any version that an
authorized administrator deliberately schedules for destruction. This is a
recovery interval, not a retention or automatic-deletion policy. Versions in
the scheduled-for-destruction state already reject cryptographic operations.
Keep required key versions available for as long as their data or backups need
to be decrypted; this module does not schedule version destruction.

## Validation

```bash
terraform -chdir=terraform/modules/kms fmt -check
terraform -chdir=terraform/modules/kms init -backend=false
terraform -chdir=terraform/modules/kms validate
```

Provider validation and dependency review do not require a live key. Keep the
committed provider lock and backend configuration in the environment root.
Real plans, API/worker wrap-and-unwrap calls, IAM access and rotation/recovery
must be checked against the deployed environment before relying on it.

## References

- [Create a key](https://docs.cloud.google.com/kms/docs/create-key)
- [Key rotation](https://docs.cloud.google.com/kms/docs/key-rotation)
- [CryptoKey rotation settings](https://docs.cloud.google.com/kms/docs/reference/rest/v1/projects.locations.keyRings.cryptoKeys)
- [Key-level roles and permissions](https://docs.cloud.google.com/kms/docs/reference/permissions-and-roles)
- [Key version states](https://docs.cloud.google.com/kms/docs/key-states)
- [Destroy and restore key versions](https://docs.cloud.google.com/kms/docs/destroy-restore)
