# CHECKOUT dev environment

First deployment stage: private PostgreSQL and the network it needs, in
`savvy-primacy-514816-p8`, `europe-west9` (Paris). This root owns the environment's
remote state and project API activation, and will be extended for later workloads.
Keep the separate frontend example out of this environment's state ownership.

## Deployment status

Provisioned on 15 November 2026. Cloud SQL reports `RUNNABLE`, the `software`
database exists, and private services peering is `ACTIVE`. Live metadata confirms
private-only IP access, `ENCRYPTED_ONLY`, backups/PITR and deletion protection.
Both bootstrap and dev post-deployment Terraform plans report no changes.

```text
Instance:   checkout-dev-postgres
Database:   software
Connection: savvy-primacy-514816-p8:europe-west9:checkout-dev-postgres
Private IP: 10.21.0.3
```

Database logins/grants, runtime secrets and application schema migrations are
still pending. No application-to-database connection or backup restore has been
tested by this provisioning step.

## Provisioned resources

- Project API activation: Compute, Service Networking and Cloud SQL Admin.
- VPC `checkout-dev`, with prepared Cloud Run and inference subnets.
- Private services range/connection. There is no public database IP.
- PostgreSQL 16 Enterprise instance `checkout-dev-postgres` and database `software`.
- One dedicated vCPU, 3,840 MB memory, single-zone availability and 20 GB SSD.
  Storage can grow to 100 GB; this limit is not a fixed billing cap.
- Encrypted connections, daily backups, seven-day PITR logs, fourteen retained
  automated backups, and instance deletion protection.

NAT is disabled for this stage. No VM, Cloud Run service, Redis, load balancer,
database user, password or application schema is created by this root yet.
Single-zone availability is a dev/demo choice, without a regional standby.
Review current Paris pricing before applying; the database is billed while running.

## Authentication and local settings

Use Terraform 1.16 and Application Default Credentials with access to the selected
project. Keep gcloud's unrelated default project out of this deployment:

```bash
gcloud auth login
gcloud auth application-default login --project=savvy-primacy-514816-p8
cp terraform/environments/dev/terraform.tfvars.example terraform/environments/dev/terraform.tfvars
cp terraform/environments/dev/backend.hcl.example terraform/environments/dev/backend.hcl
```

Select the same account for CLI and Application Default Credentials; changing
the CLI account alone does not replace Terraform's credentials.
The copied settings contain no credentials and are ignored by Git. The provider
always takes its project from `project_id`, not from the active CLI project.
Commit this root's provider lock file. Never commit state, plans, credential JSON
or a password-bearing database URL.

## Remote state and fresh checkouts

The versioned, private state bucket `savvy-primacy-514816-p8-tfstate` already
exists in Paris. Both states are remote: `bootstrap/default.tfstate` and
`environments/dev/default.tfstate`.
On a fresh checkout, create the ignored bootstrap backend override **before
initializing or planning that root**, so it loads the existing state:

```bash
cat > terraform/bootstrap/backend_override.tf <<'EOF'
terraform {
  backend "gcs" {
    bucket = "savvy-primacy-514816-p8-tfstate"
    prefix = "bootstrap"
  }
}
EOF
terraform -chdir=terraform/bootstrap init
```

Keep both states; do not re-create an existing bucket by discarding its state.
For the very first provisioning of a different project, the bootstrap root can
create its bucket with local state before adding the GCS override. That initial
workflow must migrate the existing local state with `init -migrate-state` after
the bucket exists. It is not the workflow for this already deployed environment.

To review this deployed bootstrap root, use explicit target inputs:

```bash
terraform -chdir=terraform/bootstrap plan \
  -var=project_id=savvy-primacy-514816-p8 \
  -var=region=europe-west9 \
  -var=state_bucket_name=savvy-primacy-514816-p8-tfstate
```

## Environment plan and apply

Once the remote state bucket exists:

```bash
terraform -chdir=terraform/environments/dev init -backend-config=backend.hcl
terraform -chdir=terraform/environments/dev validate
terraform -chdir=terraform/environments/dev plan -out=dev.tfplan
terraform -chdir=terraform/environments/dev show -no-color dev.tfplan
```

Check the complete plan for the intended project, Paris region, private-only
networking, sizing, protection and any unexpected replacement/deletion. Apply
that saved plan only after review; do not use an unreviewed plan or an unrelated
existing environment state. API activation must remain owned in one state.

## After instance creation

Instance creation is separate from PostgreSQL login/grants and schema deployment.
Next, configure dedicated migration/runtime database identities, store connection
secrets outside Terraform, and deploy the controlled migration job using a private
network path and the Cloud SQL Auth Proxy. A proxy on a laptop without VPC access
does not make a private-only database reachable.

Run the repository migrations before starting API/worker workloads. Verify the
schema, encrypted connectivity and backup/PITR behavior through the real deployed
path; resource creation and local mock checks alone do not establish those gates.

References: [Cloud SQL private connectivity](https://docs.cloud.google.com/sql/docs/postgres/configure-private-services-access),
[pricing](https://cloud.google.com/sql/pricing),
[Terraform GCS backend](https://developer.hashicorp.com/terraform/language/backend/gcs).
