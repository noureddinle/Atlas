# Network module

Creates the shared network for the API, worker, chat and inference models
in one GCP project and region.

## Responsibilities

| File                  | Role                                                                    |
| --------------------- | ----------------------------------------------------------------------- |
| `versions.tf`         | Terraform and Google provider requirements.                             |
| `variables.tf`        | Explicit project, region, names, address ranges and NAT option.         |
| `locals.tf`           | Subnet definitions and checks for private, non-overlapping ranges.      |
| `network.tf`          | Custom VPC with regional routing and address checks.                    |
| `subnets.tf`          | Separate Cloud Run and inference subnets with Private Google Access.    |
| `private_services.tf` | Reserved address range and private services access connection.          |
| `nat.tf`              | Optional regional Cloud Router and Cloud NAT for both workload subnets. |
| `outputs.tf`          | VPC, subnet, private services and NAT interfaces for consuming modules. |

The environment root owns provider configuration, API activation and state.
This module requires `compute.googleapis.com` and
`servicenetworking.googleapis.com` to be enabled before its resources are
created. Keep each project's API activation resources in one Terraform state.

## Environment composition

Example for a future `environments/dev/` root, after configuring its provider
and declaring its `project_id` and `region` variables:

```hcl
resource "google_project_service" "network" {
  for_each = toset([
    "compute.googleapis.com",
    "servicenetworking.googleapis.com",
  ])

  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

module "network" {
  source = "../../modules/network"

  project_id = var.project_id
  region     = var.region
  name       = "atlas-dev"

  cloud_run_subnet_cidr = "10.20.0.0/24"
  inference_subnet_cidr = "10.20.1.0/24"
  private_services_cidr = "10.21.0.0/16"
  nat_enabled           = true

  depends_on = [google_project_service.network]
}
```

These address ranges are examples. Choose ranges that also avoid any existing
networks, VPN routes or networks you intend to peer with. The module checks
its three ranges for overlap, including nested ranges; it cannot check future
external networks. All inputs except `nat_enabled` are required. NAT is
enabled by default.

The Cloud Run subnet must be `/26` or larger; size it for instance limits,
overlapping revisions and delayed address release. The inference subnet must
be `/29` or larger. The private services allocation must be `/24` or larger;
Google recommends `/16` to allow room for multiple managed services and regions.
All three inputs must use canonical RFC 1918 IPv4 network addresses, such as
`10.20.0.0/24`, rather than an address with host bits such as `10.20.0.1/24`.

## Consuming the outputs

- `module.network.network.id`: VPC ID for workloads and their firewall rules.
- `module.network.subnets.cloud_run`: subnet identifiers, region and CIDR for
  Cloud Run Direct VPC egress, including worker pools.
- `module.network.subnets.inference`: subnet identifiers, region and CIDR for
  private inference VMs.
- `module.network.private_services_access.network_id`: VPC ID that waits for
  private services access to be ready. Use it for Cloud SQL private networking
  and Redis configured with `connect_mode = "PRIVATE_SERVICE_ACCESS"`.
- `module.network.private_services_access.reserved_range_name`: allocated range
  name for managed services that accept an explicit range selection.
- `module.network.nat`: NAT and router IDs, or `null` when NAT is disabled.

Subnet outputs also wait for NAT when enabled, so dependent workloads are not
created before their outbound connectivity is ready. Managed services must be
destroyed before the private services connection can be removed.

## Workload integration

The module creates no ingress firewall rules. New custom VPCs retain the
implied deny ingress rule; model deployment must add a rule limited to the
required source subnet or tags, destination VM tags and serving port. Separate
subnets alone do not enforce traffic isolation. HTTPS endpoints and certificate
trust are configured with model deployment; production Python settings already
require HTTPS for the model URLs.

Deploy inference VMs without external IPs. NAT allows those VMs to download
model weights and reach external APIs without exposing inbound ports. Its
automatically assigned public IP addresses are not stable allowlist entries.

For Cloud Run, `PRIVATE_RANGES_ONLY` sends private traffic through the VPC while
public Tavily and provider calls use Cloud Run's internet egress. Choose
`ALL_TRAFFIC` when internet egress must pass through this NAT. With NAT disabled,
provide another outbound path for private VMs or Cloud Run `ALL_TRAFFIC`.
Private Google Access covers supported Google APIs; it does not replace internet
egress for public model registries or Tavily.

Creating NAT incurs GCP charges. No resources are created by adding these files,
running formatting checks, initializing providers or validating configuration.

## Validation

```bash
terraform -chdir=terraform/modules/network fmt -check
terraform -chdir=terraform/modules/network init -backend=false
terraform -chdir=terraform/modules/network validate
```

Run plans from the environment root after configuring its backend, real project
values and credentials. Provider lock files and backend state belong to that
root; a reusable child module only declares provider requirements.

## References

- [Cloud Run Direct VPC egress](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)
- [Cloud SQL private services access](https://docs.cloud.google.com/sql/docs/postgres/configure-private-services-access)
- [Memorystore private services access](https://docs.cloud.google.com/memorystore/docs/redis/networking)
- [Cloud NAT overview](https://docs.cloud.google.com/nat/docs/overview)
- [Providers in Terraform modules](https://developer.hashicorp.com/terraform/language/modules/develop/providers)
