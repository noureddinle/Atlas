# Artifact Registry module

Creates one regional Docker repository for the API, worker, chat and model
serving images. Image builds, pushes and runtime deployment belong to the
release process.

## Responsibilities

| File            | Role                                                        |
| --------------- | ----------------------------------------------------------- |
| `versions.tf`   | Terraform and Google provider requirements.                 |
| `variables.tf`  | Project, region, repository name and access inputs.         |
| `repository.tf` | Standard Docker repository, tag policy and lifecycle guard. |
| `iam.tf`        | Separate repository reader and writer grants.               |
| `outputs.tf`    | Repository identifiers and Docker image naming prefix.      |

Provider configuration, API activation and state belong to the environment root.
Enable `artifactregistry.googleapis.com` before creating these resources.

## Environment composition

Example for a future `environments/dev/` root that already declares its provider,
`project_id`, `region`, `image_publisher_member` and `module.identity`:

```hcl
resource "google_project_service" "artifact_registry" {
  project            = var.project_id
  service            = "artifactregistry.googleapis.com"
  disable_on_destroy = false
}

module "artifact_registry" {
  source = "../../modules/artifact-registry"

  project_id = var.project_id
  region     = var.region
  name       = "atlas-dev"

  readers = {
    gemma   = module.identity.accounts.gemma.member
    whisper = module.identity.accounts.whisper.member
  }

  writers = {
    release = var.image_publisher_member
  }

  labels = {
    environment = "dev"
  }

  depends_on = [google_project_service.artifact_registry]
}
```

`image_publisher_member` is the chosen build/release principal, such as an
existing CI service account. This module does not choose a CI provider or create
the publisher identity. Reader and writer maps default to empty, allowing
repository provisioning before access is configured. Resource policies inherited
from the project or organization still apply.

## Access and deployment principals

Readers receive `roles/artifactregistry.reader`; writers receive
`roles/artifactregistry.writer`, which includes both read and write access.
These grants apply to this repository. IAM members are added individually, so
the module does not replace other role members or the repository's full policy.
Keep map keys stable while member values can come from service-account outputs.
The same member must not be duplicated within a role map.

Service accounts, users and groups are supported through email-based IAM member
strings. Public principals are outside the module interface. External CI can
use federation to impersonate the configured publisher service account instead
of storing a service-account key file.

Choose image-pull principals according to the deployment platform:

- Compute Engine model VMs use their attached service accounts, with Docker's
  credential helper/authentication configured during deployment.
- Cloud Run pulls images through its Google-managed service agent. A Cloud Run
  runtime service account is a separate identity used by the running app.
- The build/release principal needs push access. A Cloud Run deployer may also
  need repository read access when deploying an image.

Same-project Cloud Run access can be supplied by its existing service-agent
role. If explicit repository access is required, add the actual Cloud Run
service-agent member to `readers` after it is provisioned by the environment.
For another project, grant that project's service agent access explicitly.
Do not derive or guess a service agent from a project ID; its address uses the
project number. Keep its creation and API activation dependencies in the root.

## Image references and releases

`module.artifact_registry.repository.hostname` is the Docker authentication
host. `module.artifact_registry.repository.image_prefix` is the repository path,
without an HTTPS scheme, for example:

```text
europe-west1-docker.pkg.dev/PROJECT/atlas-dev
```

Append image names such as `/api`, `/worker`, `/chat`, `/gemma` and
`/whisper`. Push a unique release tag and deploy the resulting digest, for
example `/api@sha256:DIGEST`. Outputs wait for configured IAM grants; they do
not imply that an image has been built or uploaded.

Tags are immutable by default. A tag cannot be moved to a different digest or
removed, and a tagged image cannot be deleted while immutability is enabled.
Use unique release/build tags instead of repeatedly pushing `latest`. Set
`immutable_tags = false` only when the release policy deliberately permits
mutable tags. This module configures no automatic image deletion or cleanup
policies; coordinate image retention with active and rollback revisions.

The repository has `prevent_destroy = true`. It blocks Terraform destruction
or replacement while its resource block remains configured. Removing the block
also removes the guard. Renaming or moving the repository is a release migration
that requires new image locations and deployment references.

## Validation

```bash
terraform -chdir=terraform/modules/artifact-registry fmt -check
terraform -chdir=terraform/modules/artifact-registry init -backend=false
terraform -chdir=terraform/modules/artifact-registry validate
```

Provider validation and dependency review require no live repository. Real
plans, Docker authentication, push/pull access and deployment by digest are
checked against the configured environment. Keep the committed provider lock
and backend configuration in the environment root.

## References

- [Create standard repositories](https://docs.cloud.google.com/artifact-registry/docs/repositories/create-repos)
- [Repository access control and service agents](https://docs.cloud.google.com/artifact-registry/docs/access-control)
- [Docker naming, digests and immutable tags](https://docs.cloud.google.com/artifact-registry/docs/docker/names)
- [Docker authentication](https://docs.cloud.google.com/artifact-registry/docs/docker/authentication)
