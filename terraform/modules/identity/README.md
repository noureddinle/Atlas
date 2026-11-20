# Identity module

Creates separate GCP service accounts for the application's six workloads.
The accounts provide stable identities for runtime attachment and resource
permissions configured by the owning modules.

## Responsibilities

| File           | Role                                                                    |
| -------------- | ----------------------------------------------------------------------- |
| `versions.tf`  | Terraform and Google provider requirements.                             |
| `variables.tf` | Project ID and environment-specific account name prefix.                |
| `accounts.tf`  | One service account for each workload, with stable Terraform addresses. |
| `outputs.tf`   | Account emails, IAM members and management identifiers.                 |

Provider configuration, API activation and state belong to the environment root.
Enable `iam.googleapis.com` before creating the accounts. Service accounts are
project resources, so this module does not require a region.

## Environment composition

Example for a future `environments/dev/` root that already declares its provider
and `project_id` variable:

```hcl
resource "google_project_service" "identity" {
  project            = var.project_id
  service            = "iam.googleapis.com"
  disable_on_destroy = false
}

module "identity" {
  source = "../../modules/identity"

  project_id  = var.project_id
  name_prefix = "atlas-dev"

  depends_on = [google_project_service.identity]
}
```

Keep each project's API activation resources in one Terraform state. Include an
environment in the prefix when multiple environments share a project. The
prefix is limited to 2-19 characters so every generated account ID fits GCP's
6-30 character limit without truncation or random suffixes.

## Workload identities

| Output key   | Account ID with the example prefix | Intended workload                                                  |
| ------------ | ---------------------------------- | ------------------------------------------------------------------ |
| `api`        | `atlas-dev-api`                    | Fastify API service.                                               |
| `web`        | `atlas-dev-web`                    | Optional external frontend, without database or model permissions. |
| `worker`     | `atlas-dev-worker`                 | Continuous worker process, including its Cloud Run worker pool.    |
| `chat`       | `atlas-dev-chat`                   | Python chat and voice service.                                     |
| `gemma`      | `atlas-dev-gemma`                  | Gemma inference VM.                                                |
| `whisper`    | `atlas-dev-whisper`                | Whisper inference VM.                                              |
| `migrations` | `atlas-dev-migrations`             | Controlled database migration job.                                 |

Attach each identity to its workload through the deployment resource. Google
client libraries then use Application Default Credentials from the workload's
attached identity. This module creates service account metadata and exports
identifiers; credential key files are not part of its interface.

The migration identity is separate from API and worker identities so deployment
can give it the SQL privileges needed to create extensions and apply schema
changes. PostgreSQL users and SQL privileges are configured in the database
integration step. A GCP service account alone does not grant database login or
table access. The Python chat continues requesting merchant data through
the Fastify API.

## Consuming outputs and assigning permissions

Use these output fields when composing the remaining modules:

| Expression                                  | Purpose                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `module.identity.accounts.api.email`        | API runtime service account attachment.                                        |
| `module.identity.accounts.web.email`        | Optional external frontend service account attachment.                         |
| `module.identity.accounts.worker.email`     | Worker runtime service account attachment.                                     |
| `module.identity.accounts.chat.email`       | Python runtime service account attachment.                                     |
| `module.identity.accounts.gemma.email`      | Gemma VM service account attachment.                                           |
| `module.identity.accounts.whisper.email`    | Whisper VM service account attachment.                                         |
| `module.identity.accounts.migrations.email` | Migration job service account attachment.                                      |
| `module.identity.accounts.api.member`       | IAM member string, already prefixed with `serviceAccount:`.                    |
| `module.identity.accounts.api.id`           | Service account resource identifier for management and attachment permissions. |
| `module.identity.accounts.api.unique_id`    | Immutable account identity identifier.                                         |

Every account has the same output fields. Resource references preserve creation
dependencies when these values are passed into other modules.

Keep permission grants with the resources they protect:

- KMS key access in the KMS module.
- Secret access on individual secrets in the secrets module.
- Repository access for the appropriate image-pull principals in Artifact Registry.
- Database connectivity and authentication in database/runtime integration.
- Runtime invocation and deployer attachment permissions in deployment composition.

Cloud Run image pulls normally use its service agent. Compute Engine model VMs
can use their attached identities to pull images. The Artifact Registry module
must grant access to the correct principal for each deployment type rather than
granting every runtime account repository access.

The deployer needs `iam.serviceAccounts.actAs` on an account to attach it to a
workload. Assign that permission to the deployment principal in environment
composition. The accounts created here receive resource permissions through the
owning modules; this module manages no project-wide roles or IAM policies.

## Naming and lifecycle

Each resource uses its workload key as the `for_each` address, for example
`module.identity.google_service_account.workload["api"]`. Keep these keys stable.
Import an existing account before managing it through this module.

Changing the project or prefix replaces accounts. Deleting and recreating an
account can change its identity even if its email is reused. The resources use
`prevent_destroy = true` to reject Terraform destruction and replacement while
the resource block remains configured. Removing that block also removes the
guard; it does not protect against deletion through the GCP API. Plan identity
replacement together with permission and workload changes.

## Validation

```bash
terraform -chdir=terraform/modules/identity fmt -check
terraform -chdir=terraform/modules/identity init -backend=false
terraform -chdir=terraform/modules/identity validate
```

Provider validation does not require live service accounts. Real account
creation, permission grants and runtime authentication are verified when the
environment is configured and deployed. Keep the committed provider lock and
backend configuration in the environment root when composing modules.

## References

- [Create service accounts](https://docs.cloud.google.com/iam/docs/service-accounts-create)
- [Cloud Run service identities](https://docs.cloud.google.com/run/docs/configuring/services/service-identity)
- [Compute Engine service accounts](https://docs.cloud.google.com/compute/docs/access/service-accounts)
- [Cloud Run image deployment permissions](https://docs.cloud.google.com/run/docs/deploying)
- [Service account key practices](https://docs.cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys)
- [Terraform prevent_destroy](https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle#prevent_destroy)
