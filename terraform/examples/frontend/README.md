# Frontend composition example

Shows how to connect the `web`, `interface` and `edge` modules to an existing
Fastify API and the foundation's `identity.accounts.web`. This is an example
root with illustrative values, not a configured production environment.
Frontend source applications are not included in Atlas. Supply an externally
built frontend image and static interface assets from their own repositories.

Use this composition inside the future `terraform/environments/<name>/` root.
Keep its backend configuration and provider lock there. API activation has one
owner per project: merge `google_project_service.frontend` into that root's
existing API activation resources, rather than managing the same services from
two states. The example has no backend block; configure the bootstrapped remote
state before any real apply.

## Required existing resources

- Foundation identity module with `accounts.web`, and deployer permission to act
  as that account. No SQL, Redis or model roles belong on it.
- Artifact Registry repository and Cloud Run service-agent pull permission.
- A published, digest-pinned external frontend image satisfying the
  [web container contract](../../modules/web/README.md).
- An existing API in the same project and region, configured with
  [load-balancer ingress and same-origin URLs](../../modules/edge/README.md#api-integration).
- A globally unique public bucket name, permitted by organization policies, and
  actual domains whose authoritative DNS you control.

Within a combined environment, pass references directly:

```hcl
# module.web inputs
service_account = module.identity.accounts.web
app_origin      = "https://${var.domains.app}"

# module.edge inputs
cloud_run = {
  web = module.web.service
  api = module.api.service
}
interface_bucket = module.interface.bucket
```

The example's variables let you use the same references from an existing
foundation root without creating duplicate API, identity or registry resources.
No remote-state credentials or secret payloads are included here.

## Local validation

```bash
terraform fmt -check -recursive terraform
terraform -chdir=terraform/examples/frontend init -backend=false
terraform -chdir=terraform/examples/frontend validate
```

The new modules also contain mocked plan tests; run `terraform test` in each
initialized module. Provider validation and mocks require no deployed resources.
Do not run a real plan or apply with the placeholder `.tfvars.example` values.

## Deployment sequence

1. Build and publish the external frontend image and static interface assets
   using their own source repositories.
2. Prepare the actual environment root, remote state, API configuration, release
   identities and published image. Review its complete Terraform plan.
3. Apply the reviewed environment. Upload the built static assets with cache
   metadata as described in the [interface contract](../../modules/interface/README.md).
4. Publish the output DNS records and wait for the managed certificate to be
   active. Existing DNS/certificate traffic migrations need their own rollout.
5. Verify interface index/404 behavior, dashboard deep links, login/logout, CSRF,
   browser reload/session restoration, API errors and SSE over the real HTTPS URL.

These steps are separate release gates. This example performs no image build,
asset upload, DNS mutation, database migration or cloud deployment itself.
