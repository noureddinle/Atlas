# Fastify API

Deploys the existing `apps/api/Dockerfile` image to a second-generation Cloud Run
service. The module connects the API to the existing network, PostgreSQL, Redis,
KMS and secret resources. It creates an instance-scoped Cloud SQL Client grant
and optional Cloud Run invocation grants for the API runtime identity.

## Files

| File                       | Responsibility                                                   |
| -------------------------- | ---------------------------------------------------------------- |
| `versions.tf`              | Terraform and Google provider minimums.                          |
| `variables.tf`             | Service identity, image, naming, labels and deletion protection. |
| `variables_connections.tf` | VPC, SQL proxy, encryption key and Redis TLS inputs.             |
| `variables_environment.tf` | Application settings and pinned secret references.               |
| `variables_runtime.tf`     | Capacity, invocation access and request timeout.                 |
| `environment.tf`           | Environment mapping and SQL proxy arguments.                     |
| `iam.tf`                   | SQL instance access and private invocation grants.               |
| `service.tf`               | Containers, startup order, probes, networking and traffic.       |
| `outputs.tf`               | Service identifiers and generated URL.                           |

## Composition

The environment root enables `run.googleapis.com` and `sqladmin.googleapis.com`
alongside the APIs required by the foundation modules. Keep API activation in
one project state. The deployment principal needs permission to deploy Cloud
Run, act as the API service account and manage the grants declared here. The
Cloud Run service agent needs access to both container images; image pulling
uses that service agent rather than the API runtime identity. Grant repository
read access explicitly for cross-project repositories.

The example assumes the existing foundation modules and root inputs containing
published image digests, numeric secret versions and a verified email sender.
The secret module must contain every logical secret referenced below, with its
API reader grant. Domain names are illustrative; configure the actual routes
before serving traffic.

```hcl
module "api" {
  source = "../../modules/api"

  project_id      = var.project_id
  region          = var.region
  name            = "${var.name_prefix}-api"
  image           = "${module.artifact_registry.repository.image_prefix}/api@${var.api_image_digest}"
  service_account = module.identity.accounts.api

  vpc = {
    network_id = module.network.network.id
    subnet_id  = module.network.subnets.cloud_run.id
  }

  cloud_sql = {
    connection_name = module.database.instance.connection_name
    proxy_image     = var.cloud_sql_proxy_image
  }

  kms_key_name = module.kms.key_name
  redis_tls = {
    ca_bundle = module.redis.tls_ca_bundle
  }

  configuration = {
    chat_url                = "https://chat.example.com"
    web_origin                   = "https://dashboard.example.com"
    email_from                   = var.email_from
    checkout_public_base_url     = "https://checkout.example.com/sessions"
    api_public_origin            = "https://api.example.com"
    payment_link_public_base_url = "https://checkout.example.com/links"
    payment_link_success_url     = "https://checkout.example.com/success"
    payment_link_cancel_url      = "https://checkout.example.com/cancel"
  }

  secret_env = {
    for name, key in {
      DATABASE_URL               = "database_url"
      AI_SERVICE_SECRET          = "ai_service_secret"
      CHAT_TOOL_SIGNING_KEY = "chat_tool_signing_key"
      API_KEY_PEPPER             = "api_key_pepper"
      BLIND_INDEX_KEY            = "blind_index_key"
      REDIS_URL                  = "redis_url"
      } : name => {
      secret  = module.secrets.secrets[key].secret_id
      version = var.api_secret_versions[name]
    }
  }

  capacity = {
    max_instances = 3
  }

  access = {
    allow_unauthenticated = true
  }

  depends_on = [google_project_service.required]
}
```

`api_image_digest` includes the `sha256:` prefix. `cloud_sql_proxy_image` is a
complete digest-pinned reference to the official
`gcr.io/cloud-sql-connectors/cloud-sql-proxy` image or an Artifact Registry
mirror. Choose a current v2 release supporting the arguments in
`environment.tf`; the module does not resolve mutable tags. Publish both images
and all selected secret versions before deploying the service.

Use ready outputs from the foundation modules as shown: those outputs include
the dependencies for private networking and resource-level IAM grants. No
secret payload is read or stored by this module. Only public Redis CA
certificates are passed as literal environment values. Secret versions must be
positive numeric strings; rotating a secret requires selecting a new version
and deploying a revision.

## Database connection

The Cloud SQL Auth Proxy shares the API instance's network and identity. It
connects to the instance's private IP through Direct VPC egress, encrypting the
remote connection. The API and its pg-boss producer use the existing
`DATABASE_URL` setting to reach the proxy on `127.0.0.1:5432`.

Create the PostgreSQL login and its application grants separately, run the
repository migrations and populate a URL shaped like this outside Terraform:

```text
postgresql://USER:URL_ENCODED_PASSWORD@127.0.0.1:5432/DATABASE?sslmode=disable
```

Use the actual database name from `module.database.database.name`.
`sslmode=disable` applies to this local loopback hop; the proxy encrypts and
authenticates the Cloud SQL transport. The instance remains configured to
require encrypted remote connections. The conditional `roles/cloudsql.client`
grant permits only the selected instance; it does not create PostgreSQL users,
database privileges or IAM database authentication.

The proxy's `/readiness` startup probe must pass before the API container starts.
Fastify then has a `/health/db` startup probe and `/health` liveness probe.
The proxy uses `/liveness` for its own liveness check. Database outages therefore
do not directly trip either process liveness probe. These are startup and
liveness checks, not continuous database readiness routing.

Proxy health checks listen on port 9090 for platform probes. Only the API's port
8080 is an ingress port; the SQL listener stays on loopback. Lazy refresh avoids
background certificate refresh work while request-based CPU is throttled.

## Access and configuration

`access.allow_unauthenticated` is required. For a browser-facing API, `true`
disables the Cloud Run IAM invocation check; Fastify's existing session, API-key,
chat-secret and merchant authorization rules still apply to their routes.
For `false`, use `access.invokers` for email-based IAM members. Callers must then
supply Google identity tokens as well as the application's credentials. Use
`X-Serverless-Authorization` when preserving the application's `Authorization`
header. The current Python tool client does not obtain Google identity tokens;
private invocation requires that additional transport integration.

Ingress defaults to `INGRESS_TRAFFIC_ALL` and can be restricted explicitly.
Private VPC egress does not itself restrict incoming requests. The default
`PRIVATE_RANGES_ONLY` egress reaches private PostgreSQL/Redis while other
outbound traffic uses Cloud Run's normal internet egress. `ALL_TRAFFIC` requires
the network's outbound NAT path for public destinations.

Provide explicit HTTPS application URLs. This module does not create DNS,
custom-domain mappings or a load balancer. Inputs must be known independently
of this module's generated service URL to avoid a Terraform dependency cycle.
The API and chat must also have independently resolvable addresses.
Payment-link return URLs must be supplied as a pair; omitting both preserves the
API's unavailable response for that checkout flow. No fallback destinations are
invented.

Production encryption uses the supplied KMS key. Redis requires its authenticated
`rediss://` URL in Secret Manager and the CA bundle from the Redis module. TLS
verification remains enabled. Set `redis_tls.servername` only when required by
the server certificate.

## Capacity and deployment

`capacity.max_instances` is required. Defaults are zero warm instances, 40
concurrent requests, one API CPU, 512 MiB API memory and request-based CPU
allocation. Every instance additionally reserves one CPU and 256 MiB for the SQL
proxy. Set `min_instances` when startup latency requires warm capacity. Set
`cpu_idle = false` only when instance-based CPU allocation is intended.

Budget database connections for the application pool (10), pg-boss producer pool
(5) and shared resource-notification listener (1): up to 16 per API instance with
current defaults. Include other workloads and revision overlap. The listener needs
a persistent PostgreSQL session and is shared by SSE subscribers. Cloud Run scaling
ceilings are operational controls, not strict
database connection limits. Deployments route all traffic to the latest
revision; there is no canary rollout controller in this module.

When Redis is configured, resource notifications also own one dedicated subscriber
connection per API instance, shared by chat streams. Keep it separate from
Redis command connections used for progress, caching and rate limiting.

## SSE deployment checks

The API implements chat-run, merchant-payment, merchant-payout, merchant-refund
and public-checkout SSE streams. Apply database migrations through `0043_refund_resource_notifications`
before deploying all five notification-backed consumers. They share the existing
listener connection; adding payout or refund subscribers does not allocate a
PostgreSQL connection per stream.
`request_timeout_seconds` defaults to 300, while the application bounds each stream
connection to 60 seconds and sends heartbeat comments every 15 seconds. Coordinate
environment overrides and any gateway idle/request timeout with those application
limits. Each open subscriber also occupies a concurrent request; include subscribers
when sizing `capacity.concurrency` and instance ceilings.

The application sets `Cache-Control: no-store, no-transform` and `X-Accel-Buffering: no`.
Preserve streaming and these headers through any externally configured proxy.
This module does not provision that proxy or establish its buffering behavior.
Use synthetic staging data to verify immediate snapshots, unbuffered heartbeats,
committed updates, reconnects and disconnect/shutdown cleanup through the deployed
URL. Local tests and Terraform defaults do not replace this check. See the
[SSE guide](../../../docs/sse.md) for contracts and acceptance details.

## Release validation

Deletion protection defaults to true. Builds, secret publication, database
users/grants/migrations and cloud applies are separate deployment steps. The
module does not configure payment provider adapters, payout fee policy or the
chat runtime. Deploying the API does not enable those deferred features.

Format locally, then initialize and validate the composed environment root:

```bash
terraform fmt -check -recursive terraform
```

Review the real environment plan before deployment. Provider validation alone
does not establish IAM propagation, available quota, certificate validation or
successful database, Redis, chat and email connectivity.

Implementation references: [Cloud Run container startup order](https://docs.cloud.google.com/run/docs/configuring/services/containers),
[health probes](https://docs.cloud.google.com/run/docs/configuring/healthchecks),
[public invocation](https://docs.cloud.google.com/run/docs/authenticating/public),
[Direct VPC egress](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc),
[Cloud SQL proxy configuration](https://github.com/GoogleCloudPlatform/cloud-sql-proxy#readme)
and [instance-scoped Cloud SQL IAM conditions](https://docs.cloud.google.com/sql/docs/postgres/iam-conditions).

Browser authentication uses database-backed HttpOnly sessions. Keep `WEB_ORIGIN`
an exact HTTPS origin in production, preserve `Set-Cookie` and credentialed CORS,
and prefer same-site frontend/API domains. The application defaults to lax SameSite,
a 30-minute idle expiry and a 24-hour absolute expiry. See
[browser-session deployment checks](../../../docs/browser-sessions.md).
