# Atlas dev/demo environment

This Terraform root composes the repository's dev infrastructure: project API
activation, private networking, Cloud SQL, runtime identities, Artifact Registry,
KMS, secret containers and an optional migration job. Inspect the current `.tf`
files for exact resources and defaults. Runtime application deployment is a
separate step.

The files committed here are reusable source and examples. They do not establish
that a project, state bucket, database, secret version or application already exists.
Use explicit targets from your own Google Cloud environment.

## Configure

Use Terraform satisfying `versions.tf` and Application Default Credentials for the
intended project. Start with the generic examples:

```bash
cp terraform/environments/dev/terraform.tfvars.example terraform/environments/dev/terraform.tfvars
cp terraform/environments/dev/backend.hcl.example terraform/environments/dev/backend.hcl
```

Edit the copied files before initialization. Supply your own `project_id`, region,
resource prefix, non-overlapping network ranges, database capacity and backend
bucket/prefix. The example identifiers are placeholders. Local values are ignored
by Git; never commit credentials or password-bearing connection strings.

A backend bucket must exist before initializing a GCS-backed environment. The
[bootstrap root](../../bootstrap/) can provision a new bucket. If bootstrapping
with local state, preserve and migrate that state when switching to GCS. Existing
environments must reuse their actual backend and inputs rather than adopting
example names or discarding state.

## Review and apply

```bash
terraform -chdir=terraform/environments/dev init -backend-config=backend.hcl
terraform -chdir=terraform/environments/dev validate
terraform -chdir=terraform/environments/dev plan -out=dev.tfplan
terraform -chdir=terraform/environments/dev show -no-color dev.tfplan
```

Review the complete plan for the intended project, region, private connectivity,
capacity, protection and any replacement/deletion. Apply only the reviewed saved
plan when you intend to provision resources:

```bash
terraform -chdir=terraform/environments/dev apply dev.tfplan
```

## Boundaries

- Database provisioning, login/grants, secret payloads, schema migrations and runtime
  rollout are separate steps. A created Cloud SQL instance is not a running API.
- Keep the database private and use the configured private connectivity/proxy path.
- Secret containers do not include real payloads in source. Pin numeric secret
  versions and release image digests when enabling workloads.
- The migration job is explicitly executed; wait for success before deploying
  consumers of a changed schema.
- Existing service-account IDs and other protected resource names are preserved
  where compatibility requires it. See [branding](../../../docs/branding.md).
- Review the selected resources' current availability, quota and cost in your own
  account. No sizing example is a billing cap or a production availability claim.

See the [module index](../../README.md) for API, worker pool, web, Redis, migration,
edge and static-interface composition.
