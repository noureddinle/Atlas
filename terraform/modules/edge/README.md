# Frontend HTTPS edge

Creates one global external Application Load Balancer with a reserved IPv4
address, Google-managed certificate, TLS 1.2 minimum and HTTP-to-HTTPS redirects.
It consumes existing Cloud Run service references and the public interface bucket.
The environment root enables `compute.googleapis.com`; all backends must belong
to the same project, and both Cloud Run services must be in `region`.

| HTTPS request                   | Backend                                                                    |
| ------------------------------- | -------------------------------------------------------------------------- |
| App hostname, `/v1` and `/v1/*` | Fastify API, with the full path preserved.                                 |
| App hostname, all other paths   | Next.js dashboard.                                                         |
| Canonical interface hostname    | Static Astro bucket.                                                       |
| Optional interface aliases      | Permanent redirect to canonical interface hostname, preserving path/query. |

Only the static bucket enables CDN, using origin cache headers. The API and web
backends disable CDN. Edge backend-service access logging is disabled so public
checkout capability tokens in request paths are not added to a new edge log.
Cloud Run/application logging still needs its own policy.

## API integration

When composing the existing API module, configure these values directly from
root domain inputs to avoid dependency cycles:

```hcl
configuration = {
  # Include the API module's other required settings.
  web_origin        = "https://${var.domains.app}"
  api_public_origin = "https://${var.domains.app}"
}
access = {
  allow_unauthenticated = true
  ingress              = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
}
```

Both services disable Cloud Run IAM invocation checks for browser traffic;
Fastify retains its session, CSRF, API-key and merchant authorization checks.
Restricted ingress blocks direct public `run.app` access. Internal traffic is
also accepted by that ingress mode and still requires application authorization.
The frontend example consumes an existing API reference; it cannot configure or
verify that service's actual ingress or authentication settings.

Only `/v1` routes go to Fastify. API `/internal/*` and process health routes are
not exposed on its public backend. The Python chat's internal Fastify calls
need a separately configured internal network path; they must not use this
public app origin for internal routes. Hosted checkout and payment-link page
URLs must point to implemented frontend routes; this module does not create them.

Keep `Set-Cookie`, credentialed requests and streaming response headers intact.
Serverless NEGs do not use Compute health checks or backend `timeout_sec`;
Cloud Run owns runtime limits. Existing API SSE streams last at most 60 seconds
and send heartbeat comments every 15 seconds. Verify unbuffered delivery,
reconnects and cookie authentication through staging HTTPS; see
[SSE](../../../docs/sse.md) and
[browser sessions](../../../docs/browser-sessions.md).

## DNS and activation

Publish the `dns_records` A records at the authoritative DNS provider. This
module does not own a DNS zone. Remove conflicting AAAA records or point them
to a separately configured IPv6 frontend; this module provisions IPv4 only.
Wait for certificate status `ACTIVE` before accepting HTTPS traffic. A successful
Terraform apply does not mean DNS or the certificate is ready. Certificate names
include a domain hash to permit replacement when domains change; this does not
guarantee uninterrupted certificate activation during a change.

The global load balancer, address and CDN can incur charges even when Cloud Run
has no instances. Review the actual environment plan, quotas and billing before
applying. The deployer needs Compute resource permissions; none are granted to
the web runtime identity by this module.

```bash
terraform -chdir=terraform/modules/edge init -backend=false
terraform -chdir=terraform/modules/edge validate
terraform -chdir=terraform/modules/edge test
```

Tests mock Google and run plans only; they cover routing, cache separation,
redirects, domain collisions and backend project/region boundaries.

References: [serverless NEGs](https://docs.cloud.google.com/load-balancing/docs/negs/serverless-neg-concepts),
[managed certificates](https://docs.cloud.google.com/load-balancing/docs/ssl-certificates/google-managed-certs),
[Terraform backend services](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/compute_backend_service).
