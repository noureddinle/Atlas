# Secrets module

Creates Secret Manager containers and per-secret IAM grants. Secret values are
populated by an authorized operator or release process outside Terraform.

## Responsibilities

| File           | Role                                                               |
| -------------- | ------------------------------------------------------------------ |
| `versions.tf`  | Terraform and Google provider requirements.                        |
| `variables.tf` | Project, replication region, naming and access definitions.        |
| `secrets.tf`   | Secret containers, replication, labels and deletion protection.    |
| `iam.tf`       | Separate read and version-publishing grants on individual secrets. |
| `outputs.tf`   | Secret identifiers for release and runtime composition.            |

Provider configuration, API activation and state belong to the environment root.
Enable `secretmanager.googleapis.com` before creating these resources. The
module uses standard Secret Manager resources with a user-managed payload
replica in `region`. This selects payload storage location; it does not create
the separate regional Secret Manager resource type. Replication location is a
creation-time choice and cannot be changed in place.

## Environment composition

Example subset for a future `environments/dev/` root that already declares its
provider, `project_id`, `region` and `module.identity`:

```hcl
resource "google_project_service" "secrets" {
  project            = var.project_id
  service            = "secretmanager.googleapis.com"
  disable_on_destroy = false
}

module "secrets" {
  source = "../../modules/secrets"

  project_id  = var.project_id
  region      = var.region
  name_prefix = "atlas-dev"

  secrets = {
    database_url = {
      readers = {
        api    = module.identity.accounts.api.member
        worker = module.identity.accounts.worker.member
      }
    }
    migration_database_url = {
      readers = {
        migrations = module.identity.accounts.migrations.member
      }
    }
    ai_service_secret = {
      readers = {
        api       = module.identity.accounts.api.member
        worker    = module.identity.accounts.worker.member
        chat = module.identity.accounts.chat.member
      }
    }
    redis_url = {
      readers = {
        api = module.identity.accounts.api.member
      }
    }
    tavily_api_key = {
      readers = {
        chat = module.identity.accounts.chat.member
      }
    }
  }

  labels = {
    environment = "dev"
  }

  depends_on = [google_project_service.secrets]
}
```

This is not the complete runtime secret manifest. Define each secret needed by
the selected deployment configuration. Current inputs include:

| Logical key               | Runtime setting           | Readers for the current application configuration        |
| ------------------------- | ------------------------- | -------------------------------------------------------- |
| `database_url`            | `DATABASE_URL`            | API, worker.                                             |
| `migration_database_url`  | `DATABASE_URL`            | Migrations, using a separate database login.             |
| `ai_service_secret`       | `AI_SERVICE_SECRET`       | API, worker, chat.                                       |
| `chat_tool_signing_key`   | `CHAT_TOOL_SIGNING_KEY`   | API, worker.                                             |
| `api_key_pepper`          | `API_KEY_PEPPER`          | API, worker.                                             |
| `blind_index_key`         | `BLIND_INDEX_KEY`         | API, worker.                                             |
| `resend_api_key`          | `RESEND_API_KEY`          | API, worker when email delivery is configured.           |
| `redis_url`               | `REDIS_URL`               | API shared rate limiting.                                |
| `voice_token_signing_key` | `VOICE_TOKEN_SIGNING_KEY` | Chat voice transport.                                    |
| `tavily_api_key`          | `TAVILY_API_KEY`          | Chat when public search is configured.                   |
| `hf_token`                | `HF_TOKEN`                | Gemma when gated model downloads require authentication. |

The API and worker currently load the shared Node configuration schema. It
requires the chat service secret and tool signing key in the worker even
though those fields are not used by its processing modules. Respect the current
schema when composing runtimes; narrowing configuration is a separate change.
`GCP_KMS_KEY_NAME`, public URLs and the Redis CA bundle are configuration
identifiers or public trust material and need no secret payload by themselves.

## Naming and access

Logical keys use lowercase letters, digits and underscores. An input such as
`database_url` becomes `atlas-dev-database-url`; the transformation is
unambiguous because logical keys do not accept hyphens. These IDs fit Secret
Manager's length limit. Changing the prefix or logical key changes the secret
identity and must be coordinated with version population and runtime references.

Every secret requires at least one reader. Readers receive
`roles/secretmanager.secretAccessor` on that secret. Optional `publishers` maps
on each secret grant `roles/secretmanager.secretVersionAdder`, allowing a release
identity to add versions without reading payloads or administering the secret.
Use the same stable grant-key-to-member structure as `readers` when configuring
publishers. Manage each secret/member/role grant in one state.

Email-based service accounts, users and groups are supported. The module's
interface excludes public principals. Workload member values may come from the
identity module while their logical map keys stay known during planning. A
member can appear once per role on a secret. IAM grants are additive and do not
replace the secret's entire policy. Outputs wait for all configured grants.

## Values, versions and deployment

The module has no payload input and creates no secret versions or secret-value
data sources. Its resources and outputs contain metadata and IAM members.
Provision values through an authorized Secret Manager API/CLI release step;
avoid putting them in tfvars, Terraform outputs, command arguments or logs.

Compose runtime references from
`module.secrets.secrets.database_url.secret_id` (short ID) or `.id` (full resource
identifier). Select an enabled numeric version in the deployment configuration.
First create the containers, then populate their versions, then deploy runtimes
with those pinned references. Access-ready outputs do not imply that a secret
already has a value. Value rotation and version selection belong to the release
process; there is no automatic value generation, expiration or rotation job.

Existing providers can independently put credentials into their state. In
particular, `google_redis_instance` stores its generated AUTH string. Publishing
that credential to Secret Manager does not remove its existing state copy.

Deletion protection defaults to `true`. It is a Google Terraform provider guard
stored in state and blocks Terraform deletion even if the resource block is
removed. It does not restrict direct Secret Manager API deletion. Deliberate
decommissioning requires setting the flag to `false` and applying that change
before removing the container. Preserve versions needed by active deployments
and coordinate changes to signing keys, peppers and index keys with application
compatibility and data migration requirements.

## Validation

```bash
terraform -chdir=terraform/modules/secrets fmt -check
terraform -chdir=terraform/modules/secrets init -backend=false
terraform -chdir=terraform/modules/secrets validate
```

Provider validation and dependency review need no live secrets. Real plans,
value population, pinned version selection and runtime access must be verified
when the environment is configured. Keep the committed provider lock and
backend configuration in the environment root.

## References

- [Secret-level access control](https://docs.cloud.google.com/secret-manager/docs/access-control)
- [Replication policies](https://docs.cloud.google.com/secret-manager/docs/choosing-replication)
- [Secret Manager practices and version pinning](https://docs.cloud.google.com/secret-manager/docs/best-practices)
