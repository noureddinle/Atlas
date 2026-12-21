# Atlas on AWS

Terraform for the AWS infrastructure of Atlas. It provisions resources only. It never builds images, runs migrations, writes secret values or deploys by itself.

**Status — local validation only.** Nothing has been deployed. The API, worker and webhooks encrypt with AWS KMS and exchange domain events through SNS and SQS; the service modules configure both. Files still use Cloudflare R2 and email still uses Resend, as described in [Runtime migration](#runtime-migration). See [Validation](#validation) for what has been checked.

## Architecture

```mermaid
flowchart LR
  internet((Internet)) -->|HTTPS| public[Public load balancer]
  public --> api[API]
  public -->|"/voice/stream only"| chat[Chat]

  api --> chat
  worker[Worker] --> chat
  api --> documents[Documents]
  worker --> documents

  chat -->|HTTPS| private[Private load balancer]
  private --> api
  private --> gemma[Gemma]
  private --> whisper[Whisper]
  documents --> gemma
  documents --> embeddings[Embeddings]

  worker --> sns[[SNS topic]] --> sqs[[SQS queue]] --> webhooks[Webhooks]
  webhooks -->|through NAT| merchants((Merchant endpoints))

  api & worker & webhooks --> postgres[(PostgreSQL)]
  api & worker --> redis[(Valkey)]
  api & worker --> s3[(S3 files)]
```

All services run on one ECS cluster in private subnets: Fargate for the applications, GPU instances for the models. The database and the cache sit in subnets without any internet route. The only public entry point is the load balancer, which forwards an explicit list of paths and refuses `/internal`.

The private load balancer exists because the chat service requires HTTPS for the API and both of its models in production.

## Layout

| Path                | Purpose                                              |
| ------------------- | ---------------------------------------------------- |
| `bootstrap/`        | S3 bucket that stores Terraform state                |
| `environments/dev/` | The dev environment: one file per module, plus tests |
| `modules/`          | Reusable building blocks                             |

| Module                                           | Creates                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `network`                                        | VPC, subnets, NAT, S3 endpoint, one security group per workload, private service names |
| `identity`                                       | Task role and execution role per workload, GitHub Actions roles                        |
| `registry`                                       | One ECR repository per image                                                           |
| `kms`                                            | Key that wraps application data keys                                                   |
| `secrets`                                        | Empty Secrets Manager secrets and read access for the workloads that use them          |
| `database`                                       | RDS for PostgreSQL 16                                                                  |
| `redis`                                          | ElastiCache for Valkey                                                                 |
| `storage`                                        | Private S3 bucket for application files                                                |
| `events`                                         | SNS topic, SQS webhook queue and two dead-letter queues                                |
| `email`                                          | SES domain identity                                                                    |
| `cluster`                                        | ECS cluster                                                                            |
| `migrations`                                     | Task definition for database migrations, without a service                             |
| `api`, `worker`, `webhooks`, `chat`, `documents` | One ECS service each, with its permissions and logs                                    |
| `models`                                         | GPU instances and the Gemma, Whisper and embeddings services                           |
| `edge`                                           | Load balancer, certificate, routing and optional WAF for public and private traffic    |
| `dns`                                            | Route 53 zone and records; used for public and private names                           |
| `monitoring`                                     | Alarms, failure notifications and the alert topic                                      |

To add another environment, copy `environments/dev`, change `environment`, the state key and the sizes. Modules contain no environment-specific values.

## Requirements

- Terraform 1.16 or later, below 2.0, and the AWS provider 6.75 or later, below 7.0. The exact provider version is locked in `.terraform.lock.hcl`.
- AWS CLI v2 with credentials for the target account, from IAM Identity Center or another short-lived source. Do not create access keys.
- Permission to create the resources above, including IAM roles. The first use of ECS, RDS, ElastiCache, Elastic Load Balancing or Auto Scaling in an account also needs `iam:CreateServiceLinkedRole`.

Each root configuration names its account in `aws_account_id`. Terraform stops if the credentials belong to another account.

## Remote state

State lives in `atlas-<account-id>-tfstate`, versioned, encrypted, private and TLS-only. Locking uses an S3 lock file, so there is no DynamoDB table.

The bucket must exist before it can hold state, so the first run keeps state locally:

```sh
cd terraform/bootstrap
cp terraform.tfvars.example terraform.tfvars    # set the account and the region
terraform init
terraform plan -out=bootstrap.tfplan
terraform show bootstrap.tfplan
```

Review the complete plan, including any replacements or deletions. Run `terraform apply bootstrap.tfplan` separately once you approve it. Terraform treats a saved plan as approval and will proceed without asking again.

Then move the bootstrap state into the bucket. Git ignores `backend_override.tf`.

```sh
cat > backend_override.tf <<HCL
terraform {
  backend "s3" {
    bucket       = "$(terraform output -raw state_bucket_name)"
    key          = "bootstrap/terraform.tfstate"
    region       = "$(terraform output -raw state_bucket_region)"
    encrypt      = true
    use_lockfile = true
  }
}
HCL
terraform init -migrate-state
terraform plan
```

When the plan reports no changes, delete the local `terraform.tfstate` and `terraform.tfstate.backup`.

Anyone else who runs bootstrap recreates `backend_override.tf` first. If a run is interrupted and leaves a lock, confirm nobody is applying, then use `terraform force-unlock LOCK_ID`.

## Deployment order

From the repository root, initialize the environment once. Edit the two local configuration files before running init.

```sh
cd terraform/environments/dev
cp backend.hcl.example backend.hcl              # set the state bucket
cp terraform.tfvars.example terraform.tfvars    # set the account, region and zones
terraform init -backend-config=backend.hcl
```

Enable one stage at a time. For each change, save and inspect the complete plan.

```sh
terraform plan -out=dev.tfplan
terraform show dev.tfplan
```

Review the target account and region, every resource action, IAM permissions and recurring costs. Stop on unexpected changes. Run `terraform apply dev.tfplan` separately only after approval. A saved plan [skips Terraform's interactive confirmation](https://developer.hashicorp.com/terraform/cli/commands/apply). Re-plan after editing any inputs.

1. **Foundation.** Review [ongoing costs](#cost) before provisioning. Afterwards, [publish the images](#images) to the new repositories and [provide the secrets](#secret-provisioning). Terraform refers to images by digest, never by tag.
2. **Data stores and migrations.** Set `nat_gateway_mode = "single"`, `database` and `redis`, apply, and [prepare the database roles](#database-preparation). Then set `migrations`, apply, and [run the task](#running-migrations). Apply and verify the [runtime grants](#runtime-grants) before starting any service.
3. **Application settings.** If you use `create_hosted_zone`, copy the `name_servers` output to the registrar now. Certificates for chat and public access cannot be issued until the zone is delegated. If DNS stays outside Route 53, supply `certificate_arn` and `internal_certificate_arn` instead.
4. **API, worker and webhooks.** Set `services.api`, `services.worker` and `services.webhooks` to the digests that the [images workflow](#images) reported.
5. **GPU models**, then `services.chat` and `services.documents`, which use them.
6. **Public access and alarms.** Confirm the subscription email that AWS sends to each alert address.

On subsequent releases, run the migration task with the new digest and wait for exit code 0. Apply and verify the matching grants before deploying new service digests. Keep privileges required by any service version still running.

## Images

The manual [Images workflow](../.github/workflows/images.yml) builds images and pushes them to ECR. It never deploys, applies Terraform or runs migrations.

1. Apply the foundation with `github_actions` set, then add the repository variables `AWS_ACCOUNT_ID` and `AWS_REGION` in GitHub. No AWS key is stored: the workflow assumes the `image-publish` role through OIDC.
2. Run _Images_ from a branch listed in `github_actions.publish_branches` (`main` by default). Choose the environment, the images and the architecture, which must match `cpu_architecture`. Model images are always built for X86_64.
3. Each job summary reports the image's digest. Put it in `terraform.tfvars`, then review and apply a plan as usual.

ECR tags are immutable. The workflow reuses an image only when both the commit and the architecture match (`<sha>-amd64` or `<sha>-arm64`). Model images are large, so their jobs first free disk space on the runner. The repository has no Dockerfile for documents, so the workflow cannot build it.

## Secret provisioning

Terraform creates empty secrets. The Redis token is supplied separately as an ephemeral input. `terraform output secret_arns` lists them. A service whose secret has no value cannot start.

Generate random values without showing them:

```sh
openssl rand -hex 32 | tr -d '\n' |
  aws secretsmanager put-secret-value --secret-id atlas-dev-api-key-pepper --secret-string file:///dev/stdin
```

| Secret                                                                                            | Value                                                                   |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `api-key-pepper`, `blind-index-key`, `chat-tool-signing-key`                                      | 64 hexadecimal characters, as generated above                           |
| `ai-service-secret`, `voice-token-signing-key`, `intelligence-service-secret`, `redis-auth-token` | Generate the same way                                                   |
| `redis-url`                                                                                       | `rediss://:TOKEN@ADDRESS:6379`, using the `redis` output and the token  |
| `migrations-`, `api-`, `worker-` and `webhooks-database-url`                                      | See [Database preparation](#database-preparation)                       |
| `resend-api-key`                                                                                  | From Resend, until the SES adapter exists                               |
| `vove-api-key`, `vove-webhook-secret`                                                             | From Vove. Created only when `application.verification` is set          |
| Names in `optional_secrets`                                                                       | Optional provider and model keys, `kyb-policy` and `hugging-face-token` |

> **Warning:** If you migrate existing data, copy `api-key-pepper` and `blind-index-key` from the current environment. New values invalidate every existing API key and break searches on encrypted fields.

When a new secret must exist before a running service can consume it, review the plan for creating the secret first. Populate it before rolling out the service. Always review the full environment plan after a targeted operation.

**Redis token.** ElastiCache needs the token itself, so Terraform takes it as an ephemeral variable. It is never written to the plan or the state, which means every plan and apply needs it while `redis` is set:

```sh
export TF_VAR_redis_auth_token="$(aws secretsmanager get-secret-value \
  --secret-id atlas-dev-redis-auth-token --query SecretString --output text)"
```

**Rotation.** Put a new value in the secret, then restart its readers: `aws ecs update-service --cluster atlas-dev --service atlas-dev-api --force-new-deployment`. For the Redis token:

1. Store the new token, export it again, increase `redis.auth_token_version` and apply. Both tokens now work.
2. Update `redis-url` and restart the API and the worker.
3. Set `redis.auth_token_update_strategy = "SET"`, increase the version again and apply. The old token stops working.

## Database preparation

Use the `operator_shell` output to open an [AWS CloudShell VPC environment](https://docs.aws.amazon.com/cloudshell/latest/userguide/using-cshell-in-vpc.html) that can reach private RDS. Copy the reviewed [database SQL files](modules/database/sql/) from the same release into the current directory. Install `postgresql16` if `psql` is missing.

Set `PGHOST` to the `database.address` output. Use the administrator password from `database.master_secret_arn` at the prompt. The RDS administrator installs the extensions and runs [roles.sql](modules/database/sql/roles.sql) once, before the first migration.

```sh
export PGHOST=ADDRESS PGDATABASE=atlas PGSSLMODE=verify-full PGSSLROOTCERT="$PWD/rds.pem"
curl -fsSo "$PGSSLROOTCERT" "https://truststore.pki.rds.amazonaws.com/$AWS_REGION/$AWS_REGION-bundle.pem"
psql -X -v ON_ERROR_STOP=1 -U atlas_admin -f roles.sql
```

In `psql -X -U atlas_admin`, use `\password` separately for `atlas_migrations`, `atlas_api`, `atlas_worker` and `atlas_webhooks`. Store each login in its corresponding database URL secret. Percent-encode special characters in credentials. Every database client downloads the CA bundle into its task before startup.

```text
postgres://atlas_api:PASSWORD@ADDRESS:5432/atlas?sslmode=verify-full&sslrootcert=/etc/rds-ca/bundle.pem
```

Only `atlas_migrations` owns application tables. The three services inherit the shared pg-boss schema privileges so they can enqueue inside transactions. Queue connections assume the `atlas_jobs` role by default. Keep that role without a login or any application table grants.

**Connections.** An API task can hold 16 connections, a worker or webhooks task 15. With the default limits that is at most 78, or twice that for a moment during a deployment. Raise `database.instance_class` before raising task counts. The services keep session connections because pg-boss and `LISTEN/NOTIFY` need them, so a transaction-mode pooler would break them.

## Running migrations

Applying `migrations` only registers a task definition. Run it explicitly and check its exit code:

```sh
task="$(terraform output -json migration_task)"
cluster="$(jq -r .cluster <<<"$task")"

arn="$(aws ecs run-task --cluster "$cluster" --launch-type FARGATE \
  --task-definition "$(jq -r .task_definition <<<"$task")" \
  --network-configuration "$(jq -r .network_configuration <<<"$task")" \
  --query 'tasks[0].taskArn' --output text)"

aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$arn"
aws ecs describe-tasks --cluster "$cluster" --tasks "$arn" \
  --query "tasks[0].containers[?name=='migrations'].exitCode | [0]" --output text
```

`0` means success. Anything else, including `None`, means the release must stop. `None` means the container never started: read `tasks[0].stoppedReason`. Logs are in `/atlas-dev/migrations`. The waiter gives up after ten minutes, so repeat it for a longer migration. Never run two migrations at once.

## Runtime grants

After the migration succeeds, return to the operator shell with the same PostgreSQL TLS settings and SQL files. Connect as `atlas_migrations`. Run [grants.sql](modules/database/sql/grants.sql) and [verify.sql](modules/database/sql/verify.sql) in order. Stop the release if either command fails.

```sh
psql -X -v ON_ERROR_STOP=1 -U atlas_migrations -f grants.sql &&
  psql -X -v ON_ERROR_STOP=1 -U atlas_migrations -f verify.sql
```

The grant script atomically replaces the runtime roles' public table and sequence permissions and removes the previous blanket defaults. New tables and sequences start private. Update the explicit grants and checks alongside any migration or repository change that needs new access. On an existing database with the original roles, skip role creation and run these two scripts after migration.

- The API manages authentication, merchant requests and OAuth credentials.
- The worker processes jobs, posts journals, reconciles balances and records event relay. Its session and user projections exclude credential hashes.
- Webhooks read endpoints and events, lock the merchant during fan-out, mark publication and maintain deliveries. They have no access to payouts, ledger entries, user sessions or OAuth tables.

PostgreSQL [row locks](https://www.postgresql.org/docs/16/sql-select.html) require update permission on at least one column. The grants use narrow columns where only locking is needed. Reconciliation specifically takes [table-level SHARE locks](https://www.postgresql.org/docs/16/sql-lock.html) on both journal tables. Its worker role has table-level UPDATE there, with the existing immutable ledger triggers enforcing append-only records. Verify those triggers before releasing.

## Networking

| Subnets     | Contain                                              | Internet             |
| ----------- | ---------------------------------------------------- | -------------------- |
| Public      | Public load balancer, NAT gateway                    | Direct               |
| Application | Every ECS task, GPU instances, private load balancer | Outbound through NAT |
| Database    | PostgreSQL, Valkey                                   | None                 |

`modules/network/security-groups.tf` lists every allowed connection between workloads. A missing pair is blocked.

Outbound traffic is limited to TCP 443, for AWS APIs, image pulls, Vove, Tavily, Resend, Hugging Face and merchant endpoints. Merchants who receive webhooks on another port need it in `network.webhook_delivery_ports`. The `outbound_ips` output gives the fixed source addresses. S3 traffic uses a free gateway endpoint. Interface endpoints are optional, because NAT is required for external providers anyway.

Both load balancers use `/health` for liveness. [ECS replaces unhealthy targets](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb.html), so a shared database outage should not drive replacement. A live API can still receive requests while its dependencies are unavailable. Check `/health/ready` from inside the API task during release verification and investigate non-200 responses. The public listener does not expose this endpoint. Monitor database and target 5xx alarms when monitoring is enabled.

Raw ALB access logs and WAF request sampling stay off. [ALB logs preserve the request URI](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-access-logs.html), and checkout paths contain tokens. Use aggregate metrics and redacted application logs.

Timeouts depend on each other — chat turn 100 s, then load balancer idle 115 s, API keep-alive 120 s, vLLM keep-alive 130 s. Keep that order when you change one.

## IAM

Each workload has a task role, used by its code, and an execution role, used by ECS to start it.

| Workload                            | Task role may                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| API                                 | Encrypt and decrypt with the application key; read and write files                           |
| Worker                              | Encrypt and decrypt; read and delete files; publish events; send from the configured address |
| Webhooks                            | Decrypt; consume the webhook queue                                                           |
| Chat, documents, migrations, models | Nothing                                                                                      |

Four statements use `Resource: "*"`. `ecr:GetAuthorizationToken` (execution and image publishing roles) and `ecs:DiscoverPollEndpoint` (GPU instances) support nothing narrower. In the key policy, `*` means the key itself.

**GitHub Actions** uses OIDC, without stored keys:

| Role             | Trusted for            | May                                                  |
| ---------------- | ---------------------- | ---------------------------------------------------- |
| `image-publish`  | Listed branches        | Push images                                          |
| `release`        | One GitHub environment | Run the migration task, restart and observe services |
| `infrastructure` | One GitHub environment | Whatever the operator attaches                       |

The infrastructure role exists only when you supply its policies. A role that can apply this configuration can create IAM roles, so it is close to an administrator; protect its GitHub environment with required reviewers.

Newer repositories put numeric IDs in the token subject. Check with `gh api repos/OWNER/REPO/actions/oidc/customization/sub`, and use `OWNER@OWNER_ID/REPO@REPO_ID` as `subject_repository` if so ([GitHub reference](https://docs.github.com/en/actions/reference/security/oidc)).

## Email

`email.ses` creates the domain identity and, when the domain is in the managed zone, publishes its DKIM, MAIL FROM and optional DMARC records. Otherwise publish the `email_dns_records` output yourself. New SES accounts are in a sandbox that only sends to verified addresses; request production access before real use. Some regions use another DKIM target, set with `email.ses.dkim_domain`.

## GPU models

Models are off by default and need a separate image each, because every image makes vLLM claim about 90% of a GPU. One model therefore occupies one GPU.

1. Check that the account's quota _Running On-Demand G and VT instances_ covers 8 vCPUs per `g6.2xlarge`. New accounts often have 0.
2. Push the model images and set `models`.
3. Apply. Planning fails with a clear message if the instance type is missing from the region, has too little GPU memory, or exceeds the quota.
4. Watch the service in ECS. Terraform does not wait, because the first start downloads the weights and can take more than 20 minutes.

Weights come from Hugging Face at the revision pinned in each image, and are cached on the instance disk. A new instance downloads them again. A model deployment stops the old task first, so the model is briefly unavailable. New instances use the current ECS GPU image from AWS; set `models.ami_id` to pin one.

## Cost

Costs that continue with every application switched off:

| Resource                               | Billed                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------- |
| RDS, Valkey                            | Per hour and per GB of storage                                          |
| NAT gateway                            | Per hour and per GB                                                     |
| Each load balancer                     | Per hour and per use                                                    |
| GPU instances                          | Per hour. By far the largest cost: each enabled model keeps one running |
| WAF                                    | Per month and per request                                               |
| Secrets, KMS key, hosted zones, alarms | Small monthly amounts each                                              |

The foundation incurs charges before any task runs. It creates a [customer-managed KMS key](https://aws.amazon.com/kms/pricing/), Secrets Manager resources and a Cloud Map private DNS namespace backed by a private hosted zone. Check prices in the target region. A zero task count does not eliminate those charges.

### Pause the environment

1. If the public load balancer has deletion protection enabled (the default), keep the `edge` block and set `edge.deletion_protection = false`. Review and apply that change on its own.
2. Remove `services`, `models` and `edge` together. Keep `database` and the data resources you intend to retain. Inspect a new plan, including every deletion, before applying it separately.
3. Check ongoing charges for the retained resources, including NAT, RDS and Valkey. Restore public deletion protection when re-enabling the edge.

## Recovery and rollback

- **Failed deployment:** ECS restores the previous version by itself. Set the previous digest and apply, so Terraform agrees.
- **Failed migration:** do not deploy the new services. Fix forward with a new migration, or restore the database.
- **Database:** RDS keeps seven days of point-in-time recovery. Restore into a new instance, check it, then update the database URL secrets.
- **Events:** messages the service could not process are in `atlas-dev-webhook-events-failed`. Messages SNS could not deliver are in `atlas-dev-events-undelivered`. Fix the cause, then redrive them to the webhook queue.
- **State:** restore an earlier version of the state object from the bucket's version history.
- **Encryption key:** there is no recovery after deletion, and everything encrypted with it is lost. `prevent_destroy` and a 30-day waiting period protect it.

Deletion is blocked on purpose. The database and the public load balancer have deletion protection, so removing one takes two applies: first turn the protection off, then remove it. The database also leaves a final snapshot. The file bucket can only be deleted when it is empty.

## Runtime migration

The API, worker and webhooks already use AWS KMS, SNS and SQS. Two provider changes remain. The AWS resources and IAM permissions for them already exist, but an engineer must write the adapters.

When an adapter is released, declare it in `runtime_adapters` with the names of the variables it reads. Terraform then supplies the AWS identifiers. Names marked _proposed_ do not exist in the code today. Fargate provides the region and temporary credentials, so adapters need no keys.

| From   | To  | Code change     | Blocks                        |
| ------ | --- | --------------- | ----------------------------- |
| R2     | S3  | Storage client  | File uploads and downloads    |
| Resend | SES | Email transport | Nothing: Resend keeps working |

### Field encryption

Terraform sets `CRYPTO_KEY_PROVIDER=aws-kms`, `AWS_KMS_KEY_ARN` and `AWS_REGION` for the API, the worker and webhooks; `extra_environment` cannot override them. In production the services refuse any other key provider. The field purpose is the KMS encryption context, so CloudTrail shows which kind of field each call protects.

A data key wrapped by any other key provider cannot be read. Values encrypted elsewhere must be re-encrypted with this key before the services use them; this repository has no tool for that.

### Domain events

The worker sets `EVENT_BUS_TOPIC` to the SNS topic ARN and webhooks sets `EVENT_QUEUE_URL` to its SQS queue; neither belongs to the API.

- The outbox relay publishes each event's body with the `eventId` and `eventType` attributes. An event is marked relayed only after SNS returns a message ID, and a failed publish is retried.
- SNS delivers raw messages to the webhook queue. Webhooks long-polls it for 20 seconds, at most five messages at a time, and extends the visibility timeout while a message is processed.
- A message is deleted only after the fan-out transaction commits, including when no endpoint matches. A malformed message, an unknown event or a failure stays in the queue and reaches `atlas-dev-webhook-events-failed` after `max_receive_count` receptions.
- Duplicates are safe: the fan-out ignores an event that is already published. The outbox sweeper picks up events left unpublished for two minutes.
- On SIGTERM, webhooks stops receiving, finishes the messages in progress, then stops its jobs and closes its connections.

### R2 to S3

- **Source:** `packages/infra/src/storage/r2.ts`, `apps/api/src/clients/storage.ts`, `apps/worker/src/clients/storage.ts`, `packages/config/src/env/storage.ts`.
- **Interface:** `ObjectStorage` in `packages/infra/src/storage/types.ts`.
- **Adapter:** the code already uses the AWS SDK. Remove the R2 endpoint, the `auto` region and the stored keys, and let the SDK use the task role. Proposed variable: `S3_BUCKET`. All `R2_*` variables go away, and Terraform creates no secret for them.
- **Tests:** `packages/infra/tests/storage/r2.test.ts`, plus a browser upload and download with presigned URLs. URLs signed by a task role stop working when its temporary credentials expire, which is later than the five minutes used today.
- **Data:** copy all objects with unchanged keys and compare counts and checksums. The web applications must allow the new bucket host if they set a content security policy.

### Resend to SES

- **Source:** `packages/infra/src/email/resend.ts`, `apps/worker/src/clients/email.ts`, which requires `RESEND_API_KEY` at startup.
- **Interface:** `EmailTransport` in `packages/infra/src/email/types.ts`.
- **Adapter:** `SendEmail` of the SES v2 API. SES has no idempotency key, unlike Resend. Record each sent job in PostgreSQL before acknowledging it, so a retry cannot send the same email twice. Do not add another queue.
- **Configuration:** set `runtime_adapters.email = {}`. Terraform then stops creating the Resend secret.
- **Tests:** `packages/infra/tests/email/handler.test.ts`, plus a retry after a send whose result was lost.

### Database

The migrations image runs `node dist/cli/migrate.js up` against RDS with verified TLS. `DATABASE_URL` and `JOB_QUEUE_DATABASE_ROLE` keep their meaning, and TLS settings are part of the URL. To load existing data, copy it with `pg_dump` and `pg_restore` during a write freeze, or use logical replication for a shorter one. Source and target must be PostgreSQL 16 with compatible pgvector versions. Compare row counts, and decrypt sample fields.

The images could include the RDS certificate bundle, which would remove the init container and its download at every start.

### Redis

`REDIS_URL` is the `rediss://` address of Valkey. ElastiCache uses publicly trusted certificates, so leave `REDIS_TLS_CA` and `REDIS_TLS_SERVERNAME` unset. All keys expire, so there is nothing to copy. Run `packages/infra/tests/redis`, `rate-limit` and `concurrency` against Valkey.

### Delivery and logs

- **Documents:** the repository has no Dockerfile for `apps/documents`. The image must run `src.app:create_app` on port 8080 as a non-root user, include Python on its path, and include Tesseract with French, Arabic and English data.
- **Logs:** services write to standard output, which ECS sends to CloudWatch without changes.

### Other limits

- **Chat** runs exactly one task, because voice grants are kept in process memory. Running more needs a shared grant store first. Deployments interrupt it briefly.
- **Simulator:** the partner simulator does not run in production mode and has no configuration here.

## Validation

None of these commands needs AWS credentials:

```sh
terraform fmt -check -recursive terraform

terraform -chdir=terraform/bootstrap init -backend=false
terraform -chdir=terraform/bootstrap validate

terraform -chdir=terraform/environments/dev init -backend=false
terraform -chdir=terraform/environments/dev validate
terraform -chdir=terraform/environments/dev test

docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:1.7.12 .github/workflows/images.yml
```

The tests plan every module and every stage against a mocked provider. They cover subnet and security group separation, permissions, route restrictions, disabled features and refused configurations. They cannot detect a permission that AWS denies, a missing quota, an unsupported version in a region, or whether the images start.

Terraform 1.16.2 can print an internal panic after a failed assertion that involves an IAM policy. The failure and its line number appear just above it.
