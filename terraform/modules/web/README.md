# Optional frontend runtime

This reusable module hosts an **externally built frontend image** on Cloud Run.
Atlas no longer includes a frontend application or Dockerfile. Keeping this module
available does not build or deploy a frontend from this repository.

The runtime uses `module.identity.accounts.web`, load-balancer/internal ingress,
and application-level authentication. It receives public origins only and has no
database, Redis, KMS or model permissions.

## Composition

Enable `run.googleapis.com` in the environment root. Pass `service` to the
[edge module](../edge/README.md). See the optional
[frontend composition example](../../examples/frontend/README.md) for inputs.
The deployer needs Cloud Run deployment and service-account attachment permissions;
the Cloud Run service agent needs permission to pull the supplied image.

`app_origin` is the external client's canonical HTTPS origin. The edge can route
its `/v1` requests to Fastify for same-origin browser sessions. Cloud Run IAM is
public for browser traffic, while ingress restricts direct access. Protect private
pages and API operations in their owning applications.

## External container contract

Supply a published, digest-pinned image from the frontend's own source/build:

- Listen on `0.0.0.0:$PORT`; the module configures the port and readiness probe.
- Own application authentication, private-page behavior and graceful shutdown.
- Bundle the assets required by that frontend framework.
- Configure the intended API origin at build/runtime as that framework requires.
  Public browser configuration must never include backend secrets.

The module does not require a particular frontend framework. Its previous Next.js
source application has been removed; there is no local frontend build command.

Default capacity is zero-to-two instances, one vCPU, 512 MiB and 80 concurrent
requests, with a 300-second request timeout and deletion protection enabled.
Review the actual inputs and tune them for the external application.

```bash
terraform -chdir=terraform/modules/web init -backend=false
terraform -chdir=terraform/modules/web validate
terraform -chdir=terraform/modules/web test
```

Tests use a mock Google provider and plan-only runs. Real image startup,
browser authentication and deployed proxy behavior require separate acceptance.
