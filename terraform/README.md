# Terraform infrastructure

Terraform lives under this root directory. `packages/infra` remains the shared
TypeScript runtime package for queues, Redis, rate limiting and health checks.

## Layout

- `bootstrap/`: state bucket provisioning with its own state.
- `modules/`: reusable infrastructure components.
- `examples/frontend/`: optional external frontend, static interface and HTTPS edge composition.
- `environments/dev/`: Atlas dev/demo root for private networking, database,
  runtime support resources and an optional migration job. Supply your own explicit
  project, region, backend and resource names; examples do not imply deployed resources.

| Module                                                   | Responsibility                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [network](modules/network/README.md)                     | VPC, workload subnets, private services access and outbound NAT.                                     |
| [database](modules/database/README.md)                   | Private PostgreSQL instance and application database.                                                |
| [redis](modules/redis/README.md)                         | Private Memorystore instance with TLS and AUTH.                                                      |
| [identity](modules/identity/README.md)                   | Runtime and migration service accounts.                                                              |
| [kms](modules/kms/README.md)                             | Field-encryption key and key-level usage permissions.                                                |
| [secrets](modules/secrets/README.md)                     | Secret containers, payload replication and per-secret IAM.                                           |
| [artifact-registry](modules/artifact-registry/README.md) | Docker repository and repository-level read/push grants.                                             |
| [api](modules/api/README.md)                             | Fastify on Cloud Run, private Cloud SQL proxy, runtime configuration and invocation access.          |
| [worker](modules/worker/README.md)                       | Continuous pg-boss consumers on a Cloud Run worker pool with a private Cloud SQL proxy.              |
| [migrations](modules/migrations/README.md)               | Explicitly executed PostgreSQL schema migration job with a dedicated identity and private SQL proxy. |
| [web](modules/web/README.md)                             | Optional externally built frontend container on Cloud Run; no frontend source is included.           |
| [interface](modules/interface/README.md)                 | Public versioned bucket for built static Astro assets and scoped publishers.                         |
| [edge](modules/edge/README.md)                           | HTTPS load balancer, same-origin app/API routing, interface CDN, certificate and DNS record outputs. |

## Composition boundaries

Enable each Google API in one environment/project state and pass the activation
dependency to its consuming modules. The module README examples demonstrate the
individual activation resources; centralize them in the environment's
`services.tf` when assembling the root.

Use identity outputs for KMS, secret and repository grants. Use the network's
private services output for PostgreSQL and Redis. Runtime modules consume the
ready resource outputs together with an actual image digest and pinned secret
version selections.

Execute the migration job in the release workflow and wait for success before
rolling out API and worker revisions. Creating its Terraform resource does not
run schema migrations.

Secret payloads are populated outside Terraform after containers are created.
Image builds and pushes happen outside Terraform after the repository and its
permissions are ready. Those operations precede runtime deployment. Existing
provider-generated credentials, including Redis AUTH, can still be present in
provider state; Secret Manager provisioning does not erase those copies.

The [dev environment](environments/dev/README.md) is the first deployment root.
Secret payloads, image publication and cloud applies remain separate from module
definitions. Formatting and
provider validation do not establish live connectivity, IAM propagation,
restore behavior or successful deployments.

## Local checks

Frontend hosting is prepared by the [composition example](examples/frontend/README.md).
The optional app hostname serves an externally built frontend and routes `/v1/*`
to Fastify, preserving the browser session origin. The interface hostname serves
static assets through CDN. Atlas includes neither frontend source nor interface
assets. External builds, uploads, environment composition, reviewed cloud plans,
DNS and certificate activation are separate steps.

```bash
terraform fmt -check -recursive terraform
```

Initialize and validate each environment root after it is composed. Reusable
modules declare provider minimums; the environment root constrains versions and
commits its provider lock file. Keep state, local tfvars and saved plans outside
Git using the Terraform-specific `.gitignore`.

The `web`, `interface` and `edge` modules include native `terraform test` suites
using a mock Google provider and plan-only runs. Run them in each initialized
module; they do not access live cloud resources.
