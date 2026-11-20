# Database migrations

Defines a Cloud Run Job that runs the existing `@atlas/db` migration CLI with
`up`. Job creation and execution are separate release steps. The module creates
no PostgreSQL login and executes no migrations during Terraform operations.

## Files

| File                       | Responsibility                                                  |
| -------------------------- | --------------------------------------------------------------- |
| `versions.tf`              | Terraform and Google provider minimums.                         |
| `variables.tf`             | Project, region, image, runtime identity and resource metadata. |
| `variables_connections.tf` | Private networking, SQL proxy and database secret reference.    |
| `variables_runtime.tf`     | Task resources, timeout, retries and release executors.         |
| `locals.tf`                | Labels, SQL instance binding and proxy flags.                   |
| `iam.tf`                   | Instance-restricted SQL access and job-level execution grants.  |
| `job.tf`                   | Single-task job, containers and proxy startup ordering.         |
| `outputs.tf`               | Job identifiers after execution grants are configured.          |

## Image

Build the dedicated image from the repository root when preparing a release:

```bash
docker build --platform linux/amd64 -f packages/db/Dockerfile -t YOUR_MIGRATION_IMAGE .
```

`packages/db/Dockerfile.dockerignore` limits the context to workspace build
metadata and packages, excluding local secrets and generated output. The build
compiles the database dependency graph and exports production dependencies using
the existing pnpm deployment pattern. Runtime runs as the `node` user and includes
both `dist` and the complete `sql` tree, including split migration directories.

The entry point `packages/db/src/cli/migrate-job.ts` runs `migrate.js up` as a child
Node process. It preserves the existing CLI's migration ordering, output and exit
status. It forwards SIGINT/SIGTERM to the child and reports interruptions as
failures. Local migration/rollback commands continue to use the unchanged
`migrate.ts` CLI directly.

The proxy's localhost admin endpoint is enabled with `--quitquitquit`. After the
CLI exits, the job entry point calls it through `cloud-sql-proxy.ts`, with a
five-second timeout. Cleanup runs after both successful and failed migrations;
shutdown failure makes the job fail. This lets both containers finish instead
of leaving the sidecar running after a successful migration.

## Composition

Enable `run.googleapis.com` and `sqladmin.googleapis.com` in the environment's
central API activation resources. The Cloud Run service agent needs access to
both images. The deployer needs permission to manage the job and its grants and
act as the migrations service account.

Create a dedicated `migration_database_url` container through the secrets module,
with only the migrations runtime identity as its reader. Use a PostgreSQL login
with the DDL, ownership and extension privileges required by the checked-in SQL.
Prepare that login and its grants separately. API/worker database credentials
must remain separate from this migration credential.

Example using the existing foundation modules and root release inputs:

```hcl
module "migrations" {
  source = "../../modules/migrations"

  project_id      = var.project_id
  region          = var.region
  name            = "${var.name_prefix}-migrations"
  image           = "${module.artifact_registry.repository.image_prefix}/migrations@${var.migration_image_digest}"
  service_account = module.identity.accounts.migrations

  vpc = {
    network_id = module.network.network.id
    subnet_id  = module.network.subnets.cloud_run.id
  }

  cloud_sql = {
    connection_name = module.database.instance.connection_name
    proxy_image     = var.cloud_sql_proxy_image
  }

  database_secret = {
    secret  = module.secrets.secrets.migration_database_url.secret_id
    version = var.migration_database_secret_version
  }

  executors = {
    release = var.release_iam_member
  }

  depends_on = [google_project_service.required]
}
```

`migration_image_digest` includes `sha256:`. `cloud_sql_proxy_image` is a complete
digest-pinned reference to an approved Cloud SQL Auth Proxy v2 release or an
Artifact Registry mirror. The release must support the health, admin and
shutdown flags in `locals.tf`. Publish both images and populate the selected
numeric secret version before creating an executable release configuration.

Use ready outputs as shown so private networking and secret-reader grants are
dependencies. The secret reference is a same-project short ID and pinned numeric
version; `latest` is rejected. No password or secret payload enters this module.
Only `DATABASE_URL` is required by the migration CLI; chat, Redis, email and
field-encryption secrets are not mounted.

The secret's URL points at the local proxy and the actual application database:

```text
postgresql://MIGRATION_USER:URL_ENCODED_PASSWORD@127.0.0.1:5432/DATABASE?sslmode=disable
```

The proxy connects over private IP and encrypts the remote SQL transport. Its
database listener and admin endpoint bind to loopback. Port 9090 is used for the
platform's `/readiness` startup probe; the migration container depends on that
probe succeeding. The module configures no public invocation endpoint.

The conditional Cloud SQL Client grant permits transport access to the selected
instance. PostgreSQL authentication and schema privileges come from the separate
migration database login. Neither IAM grant creates a database user or grants
PostgreSQL privileges. `executors` receive `roles/run.invoker` on this job, which
allows execution without configuration overrides; it does not grant the runtime
identity's database credential to the release principal.

## Release ordering

The job uses one task and parallelism of one, with zero automatic retries by
default. Separate job executions can still overlap: serialize releases for each
environment. Existing Kysely migration locking remains in effect. Select a
matching immutable image digest before execution and prevent another release
from updating the job until the current execution has finished.

After job provisioning, explicitly execute it and wait for success:

```bash
gcloud run jobs execute YOUR_MIGRATION_JOB \
  --project=YOUR_GCP_PROJECT \
  --region=YOUR_GCP_REGION \
  --wait
```

This command runs schema changes; it belongs in the controlled release workflow.
Roll out the matching API and worker revisions only after it succeeds. A
Terraform dependency on the job resource does not establish that migrations have
run. Keep schema changes compatible with any revisions still serving traffic.

Defaults are a 900-second per-attempt deadline, one migration CPU and 512 MiB,
plus one proxy CPU and 256 MiB. The deadline includes startup and shutdown. A
240-second proxy probe budget precedes the CLI; task timeout inputs start at 300
seconds. Explicitly enabling retries repeats the CLI against the recorded Kysely
migration state and multiplies the possible execution time. Review failure
causes and migration transaction behavior before changing retry policy.

The job runs forward migrations only. It does not automatically roll back schema
changes, provision application roles, prepare pg-boss's separate schema or deploy
application revisions. Deletion protection defaults to true.

## Validation

```bash
terraform fmt -check -recursive terraform
```

Validate the composed root with its pinned provider and review its actual plan.
Formatting, provider validation and CLI packaging checks do not establish live
SQL connectivity, login privileges or successful application of the migration
history. Docker builds, image publication and job execution are separate steps.

References: [Cloud Run jobs](https://docs.cloud.google.com/run/docs/create-jobs),
[job startup ordering](https://docs.cloud.google.com/run/docs/configuring/jobs/containers),
[job startup probes](https://docs.cloud.google.com/run/docs/configuring/jobs/healthchecks),
[job execution](https://docs.cloud.google.com/run/docs/execute/jobs),
[proxy admin endpoint](https://github.com/GoogleCloudPlatform/cloud-sql-proxy#localhost-admin-server)
and [Dockerfile-specific ignore files](https://docs.docker.com/build/concepts/context/#dockerignore-files).
