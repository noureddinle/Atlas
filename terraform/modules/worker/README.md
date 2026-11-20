# Background worker

Runs the existing `apps/worker/Dockerfile` image in a Cloud Run worker pool with
a private-IP Cloud SQL Auth Proxy sidecar. The worker continuously consumes
pg-boss jobs and runs its existing recovery schedules. Instance count is an
explicit input; there is no automatic queue-depth scaling in this module.

## Files

| File                       | Responsibility                                                    |
| -------------------------- | ----------------------------------------------------------------- |
| `versions.tf`              | Terraform and Google provider minimums.                           |
| `variables.tf`             | Project, region, identity, image, labels and deletion protection. |
| `variables_connections.tf` | Private network, SQL proxy and KMS inputs.                        |
| `variables_environment.tf` | Shared configuration and pinned secret references.                |
| `variables_runtime.tf`     | Manual instance count, CPU and memory.                            |
| `environment.tf`           | Runtime environment and SQL proxy arguments.                      |
| `iam.tf`                   | Cloud SQL Client grant restricted to the selected instance.       |
| `pool.tf`                  | Worker pool, containers, resource limits and revision allocation. |
| `outputs.tf`               | Provisioned pool identifiers.                                     |

## Composition

Enable `run.googleapis.com` and `sqladmin.googleapis.com` in the environment's
central API activation resources, alongside the foundation modules' APIs.
Choose a region supporting worker pools and place the subnet and SQL instance
in that region. Use the ready outputs from the existing foundation modules so
their networking and IAM dependencies are preserved.

The deployment principal needs worker-pool deployment permissions and permission
to act as the worker service account and manage the SQL IAM grant. The Cloud Run
service agent needs permission to pull both container images, including an
explicit reader grant when their repository is in another project. The worker
runtime identity uses its own per-secret access grants and KMS key grant.

This example assumes root inputs with actual image digests and numeric secret
versions, and secret containers with the worker reader grants shown below.
Example domains must be replaced with the configured environment addresses.

```hcl
module "worker" {
  source = "../../modules/worker"

  project_id      = var.project_id
  region          = var.region
  name            = "${var.name_prefix}-worker"
  image           = "${module.artifact_registry.repository.image_prefix}/worker@${var.worker_image_digest}"
  service_account = module.identity.accounts.worker

  vpc = {
    network_id = module.network.network.id
    subnet_id  = module.network.subnets.cloud_run.id
  }

  cloud_sql = {
    connection_name = module.database.instance.connection_name
    proxy_image     = var.cloud_sql_proxy_image
  }

  kms_key_name = module.kms.key_name

  configuration = {
    chat_url = "https://chat.example.com"
    web_origin    = "https://dashboard.example.com"
  }

  secret_env = {
    for name, key in {
      DATABASE_URL               = "database_url"
      RESEND_API_KEY             = "resend_api_key"
      AI_SERVICE_SECRET          = "ai_service_secret"
      CHAT_TOOL_SIGNING_KEY = "chat_tool_signing_key"
      API_KEY_PEPPER             = "api_key_pepper"
      BLIND_INDEX_KEY            = "blind_index_key"
      } : name => {
      secret  = module.secrets.secrets[key].secret_id
      version = var.worker_secret_versions[name]
    }
  }

  capacity = {
    instance_count = 1
  }

  depends_on = [google_project_service.required]
}
```

`worker_image_digest` includes the `sha256:` prefix. `cloud_sql_proxy_image` is a
complete digest-pinned image reference to a current Cloud SQL Auth Proxy v2
release, either the official `gcr.io/cloud-sql-connectors/cloud-sql-proxy` image
or an Artifact Registry mirror. The release must support the flags declared in
`environment.tf`. Publish the images and selected secret versions before
deploying the pool. No image is built or pushed by Terraform.

## Configuration and identity

The module uses the existing shared `getConfig()` schema. This currently requires
the chat URL, web origin, chat service secret and tool signing key even
though the default worker neither calls the chat nor serves HTTP. Preserve
the same configured values as the API. These settings do not grant merchant
access or expose an HTTP endpoint. No runtime configuration refactor is included.

The worker requires `RESEND_API_KEY` for email delivery and uses the `from` address
already contained in the encrypted email job. The API configures its own verified
`EMAIL_FROM` when producing these jobs. Production field encryption uses the
supplied KMS key, `API_KEY_PEPPER` and `BLIND_INDEX_KEY` under the existing shared
configuration contract. The default worker does not use Redis.

The secret module must give the worker identity `secretAccessor` on all six
selected secrets. The KMS module must grant that identity key usage. This module
adds only the instance-restricted Cloud SQL Client permission. It does not create
service account keys, PostgreSQL users or database grants.

Only secret IDs and pinned numeric version selections enter Terraform. Payloads
remain in Secret Manager; `latest` is rejected. Rotate by selecting a new version
and deploying a new revision. Required settings and Cloud Run's reserved
environment names cannot be overridden through `secret_env`.

## Database startup and shutdown

Populate `DATABASE_URL` outside Terraform with the actual PostgreSQL login and
database name, pointing to the sidecar:

```text
postgresql://USER:URL_ENCODED_PASSWORD@127.0.0.1:5432/DATABASE?sslmode=disable
```

The local hop uses loopback. The proxy authenticates and encrypts the remote
connection and uses the SQL instance's private IP through Direct VPC egress.
The PostgreSQL login, application/pg-boss grants and repository migrations must
be prepared before starting the worker. The database wait does not run migrations.

With the minimum Google provider version 7.4.0, worker-pool containers have no
Terraform startup/liveness probe or container dependency fields. Both containers
may therefore start together. `apps/worker/src/bootstrap/database.ts` waits for
an authenticated `SELECT 1` before configuring consumers or starting pg-boss.
The driver check lives in `packages/db/src/client/connection.ts`, uses a dedicated
connection with five-second connection/query timeout settings and closes it after
each attempt. Connection failures retry every two seconds within a 120-second
deadline. Authentication, database-selection and access-denied errors fail
immediately. Shutdown aborts the wait and closes its active connection.

The existing SIGTERM handler aborts work and drains pg-boss before closing the
shared database pool. The queue's current graceful-stop budget is eight seconds;
the proxy allows up to nine seconds for open connections during shutdown. Cloud
Run can still terminate interrupted jobs, so existing leases, idempotency and
queue retries remain necessary.

A successful Terraform deployment does not establish consumer health. Check the
`Worker ready` log, enabled queue names, startup failures and job processing in
Cloud Logging. No continuous readiness endpoint or probe is configured here.
Provider upgrades can add platform probes separately when their schema exposes
them.

## Capacity and network

`capacity.instance_count` is required. Start with one worker; zero stops all
instances and leaves queued work pending. Additional instances consume the same
queues through pg-boss. Jobs retain their existing per-process concurrency and
at-least-once delivery behavior. The module assigns all instances to the latest
revision; it does not implement a canary controller or external autoscaler.

Each instance defaults to one worker CPU and 512 MiB, plus one SQL proxy CPU and
256 MiB. Worker-pool CPU is continuously allocated, and running instances incur
cost while idle. Budget database connections for up to 15 pooled connections per
worker instance with current defaults, plus startup checks, revision overlap and
the API/other workloads. The startup check connection closes before the queue
starts. Deletion protection defaults to true.

Direct VPC egress defaults to `PRIVATE_RANGES_ONLY`. Public email/webhook traffic
uses normal outbound internet access. Set `ALL_TRAFFIC` only with an outbound
NAT path for public destinations. The SQL listener binds to loopback; the module
does not configure a public invocation URL or invoker grants.

The default entry point enables email, authenticated callback processing, outbox
publication and webhook delivery. Payment-provider-backed modules still require
the real `configureProcessing` adapters described in the
[worker module guide](../../../apps/worker/src/modules/README.md). Provisioning
this pool does not configure deferred provider integrations.

## Validation and release

```bash
terraform fmt -check -recursive terraform
```

Initialize and validate the composed environment, then review its actual plan.
Apply infrastructure only after image publication, secret population and database
preparation. Local provider validation does not exercise GCP IAM propagation,
quota, PostgreSQL privileges, KMS access or actual email/webhook delivery.

References: [worker-pool deployments](https://docs.cloud.google.com/run/docs/deploy-worker-pools),
[manual scaling and billing](https://docs.cloud.google.com/run/docs/configuring/workerpools/manual-scaling),
[container runtime contract](https://docs.cloud.google.com/run/docs/container-contract),
[Cloud SQL Auth Proxy](https://github.com/GoogleCloudPlatform/cloud-sql-proxy#readme)
and [instance-scoped SQL IAM](https://docs.cloud.google.com/sql/docs/postgres/iam-conditions).
