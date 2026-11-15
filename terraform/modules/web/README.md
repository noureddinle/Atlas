# Dashboard runtime

Deploys a digest-pinned Next.js container to Cloud Run, using the dedicated
`module.identity.accounts.web` identity. The service accepts load-balancer and
internal ingress, disables the Google invocation check for browser traffic, and
delegates authentication to the application. It receives public origins only;
it has no database, Redis, KMS or model permissions.

## Composition

Enable `run.googleapis.com` in the environment root. Pass `service` to the
[edge module](../edge/README.md). See the
[frontend composition example](../../examples/frontend/README.md) for inputs.
The deployer needs permission to deploy Cloud Run and act as the web service
account. Image pulls use the Cloud Run service agent; grant it repository access
in the Artifact Registry module when required, especially across projects.

`app_origin` must be the canonical HTTPS app origin. The edge routes its `/v1`
paths to Fastify, so browser sessions use the same origin as the dashboard.
The generated `run.app` URL is restricted by ingress. Every request is public at
the Cloud Run IAM layer; protect merchant pages and APIs in the application.

## Container contract

`apps/web` now uses Next.js App Router and supplies a standalone
[Dockerfile](../../../apps/web/Dockerfile). Its container contract is:

- Next.js `output: "standalone"`, including `public` and `.next/static` assets.
- A server listening on `0.0.0.0:$PORT`; Cloud Run supplies port `8080`.
- A public `GET /health` returning `200` based on process health without querying
  Fastify, PostgreSQL, Redis or model services.
- Application API requests targeting the exact `app_origin`, under `/v1`.

`NODE_ENV`, `HOSTNAME`, `APP_ORIGIN` and `API_PUBLIC_ORIGIN` are supplied at runtime.
The frontend defaults to the browser origin in production. If overriding
`NEXT_PUBLIC_API_BASE_URL`, set it to `app_origin` **during image build**: Next.js inlines `NEXT_PUBLIC_*` values into client bundles.
Runtime environment variables do not replace those values. Relative `/v1` URLs
are also suitable for browser requests. Server-side requests need an absolute
origin and must deliberately forward the current session cookie; keep private
responses and fetches uncached. Never put credentials in public build variables.

## Capacity and checks

`capacity.max_instances` is mandatory. Defaults are zero warm instances, one CPU,
512 MiB memory and 80 concurrent requests. Tune them for the actual Next.js
workload; deletion protection defaults to true. The request timeout defaults to
300 seconds. Backend API streams have their own concurrency and timeout budget.

```bash
terraform -chdir=terraform/modules/web init -backend=false
terraform -chdir=terraform/modules/web validate
terraform -chdir=terraform/modules/web test
```

Tests use a mock Google provider and plan-only runs. Real image startup, SSR
session forwarding and browser authentication require staging acceptance.

References: [Next.js deployment](https://nextjs.org/docs/app/getting-started/deploying),
[self-hosting](https://nextjs.org/docs/app/guides/self-hosting),
[Cloud Run ingress](https://docs.cloud.google.com/run/docs/securing/ingress).
