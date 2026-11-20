# Static Astro hosting

Creates a public Cloud Storage bucket for built Astro assets. The
[edge module](../edge/README.md) provides HTTPS and CDN in front of it. There is
no interface runtime service account, Node server or application secret here.

The environment root enables `storage.googleapis.com`. The bucket uses uniform
IAM, object versioning, `force_destroy = false` and lifecycle destruction
protection. Public access is object-viewer only. `publishers` grants object-admin
on this bucket to named release principals; no project-wide role is granted.
Choose a globally unique bucket name. An organization policy enforcing Public
Access Prevention or restricting public IAM must permit this public-site design
before deployment; this module does not change organization policies.

## Publication contract

Create the Astro app separately with static output, directory-format pages and
a generated `404.html`. Build it outside Terraform and upload only the contents
of its `dist/` directory. Never upload source, `.env` files or private documents.
Terraform owns the bucket and IAM; the release workflow owns objects and their
metadata. No application objects are tracked in Terraform state.

Set object `Content-Type` correctly and use deliberate `Cache-Control` metadata:

| Objects                                     | Suggested cache policy                       |
| ------------------------------------------- | -------------------------------------------- |
| Content-hashed `_astro/*` assets            | `public,max-age=31536000,immutable`          |
| HTML, including `index.html` and `404.html` | `public,max-age=0,must-revalidate`           |
| Stable URLs such as favicons and robots.txt | A short explicit TTL matching release needs. |

The CDN uses origin headers and has negative caching disabled. Upload immutable
assets before HTML, preserve assets needed by older pages, and set headers as
part of every release. Do not mark unhashed assets immutable. Bucket versioning
helps recover overwritten objects; it is not a coordinated site rollback.
Plan retention/cleanup for old object versions as storage usage grows.

The bucket website configuration uses `index.html` and `404.html`. Validate `/`,
one nested Astro page, its trailing-slash behavior, missing pages and asset MIME
types through the actual HTTPS edge before directing users to it. The output
bucket URL is not a custom-domain HTTPS endpoint.

```bash
terraform -chdir=terraform/modules/interface init -backend=false
terraform -chdir=terraform/modules/interface validate
terraform -chdir=terraform/modules/interface test
```

Mocked plan tests verify publication permissions and bucket configuration without
uploading assets or calling Google Cloud.

References: [Astro on Google Cloud](https://docs.astro.build/en/guides/deploy/google-cloud/),
[Cloud Storage HTTPS static hosting](https://docs.cloud.google.com/storage/docs/hosting-static-website).
