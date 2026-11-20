# Database module

Creates one Cloud SQL PostgreSQL 16 Enterprise instance and one UTF-8 application
database. The API, worker and pg-boss use this database so business writes and
job enqueueing can share a transaction. Python continues reading merchant data
through the API.

## Responsibilities

| File           | Role                                                                            |
| -------------- | ------------------------------------------------------------------------------- |
| `versions.tf`  | Terraform and Google provider requirements.                                     |
| `variables.tf` | Validated identity, capacity, networking, backup and maintenance inputs.        |
| `instance.tf`  | Private Cloud SQL instance, encrypted connections, storage and recovery policy. |
| `database.tf`  | Application database, with abandonment instead of automatic deletion.           |
| `outputs.tf`   | Instance and database identifiers for consuming modules.                        |

The environment root owns provider configuration, API activation and state.
Enable `sqladmin.googleapis.com` before creating this module's resources.
Compute and Service Networking APIs and the private services connection must
also be ready; the network module's output carries that dependency.

## Environment composition

Example for a future `environments/dev/` root that already declares its provider,
`project_id` and `region` variables, and `module.network`:

```hcl
resource "google_project_service" "database" {
  project            = var.project_id
  service            = "sqladmin.googleapis.com"
  disable_on_destroy = false
}

module "database" {
  source = "../../modules/database"

  project_id    = var.project_id
  region        = var.region
  name          = "atlas-dev-postgres"
  database_name = "software"

  private_services_access = module.network.private_services_access
  tier                    = "db-custom-2-7680"
  availability_type       = "ZONAL"

  storage = {
    initial_size_gb     = 20
    autoresize_limit_gb = 100
  }

  labels = {
    environment = "dev"
  }

  depends_on = [google_project_service.database]
}
```

Pass the complete `module.network.private_services_access` output. Its explicit
dependency ensures the private connection exists before Cloud SQL uses the
network, and managed services are destroyed before their connection is removed.
This module expects the VPC and instance to belong to the same project.

The example region comes from the environment. Keep the instance and application
workloads in the same region unless another placement is deliberately required.
These files create no running services until an environment is planned and
applied.

## Capacity and recovery

| Input                 | Behavior                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `tier`                | Required Enterprise custom tier; the example has 2 vCPUs and 7,680 MB RAM.               |
| `availability_type`   | Required: `ZONAL` for one zone or `REGIONAL` for high availability.                      |
| `storage`             | Defaults to 20 GB SSD with automatic growth up to 100 GB. Use a limit of `0` for no cap. |
| `backups`             | Daily at `02:00` UTC, retain 14 successful automated backups and 7 days of PITR logs.    |
| `maintenance_window`  | Sunday at `03:00` UTC using the `stable` update track.                                   |
| `deletion_protection` | Defaults to `true` for both Terraform and the Cloud SQL API.                             |
| `labels`              | Optional labels, with `managed_by = "terraform"` enforced by the module.                 |

PostgreSQL 16 and Enterprise edition are explicit, matching the existing local
PostgreSQL major version and keeping the instance on custom Enterprise tiers.
GCP validates the requested CPU/memory combination and regional availability.
The module deliberately excludes shared-core and Enterprise Plus tiers.

Storage's `initial_size_gb` is used at creation. Terraform ignores later disk
size differences so automatic growth does not cause a shrink request. Changing
that input will not resize an existing disk. To change capacity later, adjust
the growth limit or perform an explicit Cloud SQL disk expansion; disks cannot
be shrunk. Monitor remaining space, especially when using a growth limit.

Backups and PITR are always enabled. Enterprise log retention accepts 1-7 days;
backup count accepts 1-365. Backup count is not a promise of calendar-day
coverage. Keep enough successful backups to anchor the intended recovery window.
`backups.location` defaults to the instance region and can be set explicitly to
another supported backup location. Restore and failover must be exercised after
deployment; configuration validation does not prove recoverability.

## Connections and schema ownership

Public IPv4 is disabled, and `ENCRYPTED_ONLY` rejects unencrypted database
connections. Runtime modules must configure private VPC connectivity and either
a Cloud SQL Auth Proxy/Connector or direct TLS with trusted server verification.
A Cloud SQL Auth Proxy must use the private IP path and a service identity with
`roles/cloudsql.client`; proxy connectivity does not grant PostgreSQL privileges
or replace database authentication.

`module.database.instance.connection_name` identifies the instance for a proxy
or connector. `module.database.instance.private_ip_address` is available for
direct TLS clients. `module.database.database.name` supplies the database name.
Instance outputs wait for the application database to exist.

Database users, SQL grants, credentials, secret access and the runtime
`DATABASE_URL` are configured in their deployment steps. No user, password,
private key or credential-bearing connection string is generated by this module.
Do not put credentials into Terraform variable values or build them into these
outputs. The existing Node clients use `DATABASE_URL`; private IP alone does not
configure their TLS or authentication.

Tables, extensions, accounting functions and migrations remain in `packages/db/`.
Run migrations once as a controlled deployment step with an appropriately
privileged database identity before starting API and worker processes. The
existing initial migration installs `pgcrypto` and `citext`; the migration
identity must be allowed to install these supported Cloud SQL extensions.

## Deletion and replacement

Instance deletion protection is enabled in Terraform and the Cloud SQL API.
Deliberate decommissioning requires setting `deletion_protection = false` and
applying that change before removing the instance. Existing backups are retained
according to their applicable retention rules after a deliberate deletion.

The application database uses `deletion_policy = "ABANDON"`. Removing its
Terraform resource leaves the database in place and removes it from state;
import it before managing it again. Renaming `database_name` creates a different
database and abandons the old one; it does not move application data. Instance
renames also require replacement. Review replacements as data migration work.
Abandonment does not preserve a database when its entire instance is deleted.

## Validation

```bash
terraform -chdir=terraform/modules/database fmt -check
terraform -chdir=terraform/modules/database init -backend=false
terraform -chdir=terraform/modules/database validate
```

Formatting, provider schema validation and dependency review do not require a
live database. Environment plans, migrations, TLS connectivity, backups and
failover need the real GCP environment and are separate deployment checks.
Keep the committed provider lock and backend configuration in the environment
root when composing the modules.

## References

- [Create Cloud SQL PostgreSQL instances](https://docs.cloud.google.com/sql/docs/postgres/create-instance)
- [Configure private services access](https://docs.cloud.google.com/sql/docs/postgres/configure-private-services-access)
- [Configure SSL/TLS](https://docs.cloud.google.com/sql/docs/postgres/configure-ssl-instance)
- [Cloud SQL Auth Proxy](https://docs.cloud.google.com/sql/docs/postgres/sql-proxy)
- [Backups](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backups)
- [Point-in-time recovery](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/pitr)
- [Supported PostgreSQL extensions](https://docs.cloud.google.com/sql/docs/postgres/extensions)
