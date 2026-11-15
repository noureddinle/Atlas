# Dashboard

Next.js App Router frontend for the existing Fastify API. The API client,
TanStack Query hooks, cookie sessions and merchant/mode cache scopes remain in
their established layers; see [HOOKS.md](HOOKS.md).

## Local development

Use Node.js 22 and the workspace's pinned pnpm version. From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --filter @software/contract... build
pnpm --filter @software/web dev
```

Next.js listens on `http://localhost:5173`; Fastify remains a separate service on
port 3000. Keep its `WEB_ORIGIN=http://localhost:5173`. The optional
`apps/web/.env.local` uses the public variables in [.env.example](.env.example).

## Routes and boundaries

| Route        | Behavior                                                  |
| ------------ | --------------------------------------------------------- |
| `/`          | Redirects to `/dashboard`.                                |
| `/dashboard` | Existing dashboard page shell.                            |
| `/c/[token]` | Existing public checkout page shell.                      |
| `/health`    | Process-only JSON health response, without backend calls. |
| Unknown path | Page-not-found response.                                  |

`src/app/` owns route files, the root layout and the client provider boundary.
Hook implementations declare `"use client"`. Pure API functions, cache keys and
domain types retain their existing responsibilities. The page shells do not yet
implement merchant screens or hosted payment behavior.

Session restoration starts in the browser after hydration. Server rendering
creates an isolated runtime with no shared credentials or cache. Future private
server-side reads must create a request-scoped API client, deliberately forward
the current session cookie, and remain uncached; do not reuse the browser runtime
or create a server-wide authenticated QueryClient.

Microphone capture loads `/worklets/pcm-capture.worklet.js` from `public/` only
when capture starts. This preserves the same-origin audio module without a
bundler-specific worker import. Actual microphone capture needs HTTPS (or
localhost), browser permission and a connected assistant provider.

## Production and containers

Production browser requests default to the current HTTPS origin. The
[Terraform edge](../../terraform/modules/edge/README.md) sends that origin's
`/v1` requests directly to Fastify and other app paths to Next.js. Next.js does
not add another API server, session implementation or production proxy.

For a separate API origin, supply `NEXT_PUBLIC_API_BASE_URL` **at build time**.
Next.js inlines it into browser JavaScript; changing Cloud Run environment
variables after publishing does not rewrite the bundle. Never expose secrets
through a `NEXT_PUBLIC_*` value. Same-origin routing is preferred for the
existing host-only session cookie.

Build from the repository root:

```bash
docker build -f apps/web/Dockerfile -t software-web .
docker run --rm -p 8080:8080 software-web
```

The image uses Next.js standalone output, includes public worklets and generated
static assets, runs as the Node user, and listens on `0.0.0.0:$PORT` (8080 by
default). For a deliberate public URL override, pass Docker
`--build-arg NEXT_PUBLIC_API_BASE_URL=https://app.example.com`.
It has no backend credentials or database connection.

Outside Docker, `pnpm --filter @software/web build` builds the app and
`PORT=8080 pnpm --filter @software/web start` runs it. Turbo caches `.next/`
build artifacts except `.next/cache` and includes the public API URL and local
environment files in the build cache key.

## Checks

```bash
pnpm --filter @software/web typecheck
pnpm --filter @software/web test
pnpm --filter @software/web lint
pnpm --filter @software/web build
```

Tests use fake API transport and include server-render isolation. A published
image still needs staging checks for cookies, CSRF, SSE and browser microphone
behavior through the actual HTTPS edge.

References: [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output),
[public environment variables](https://nextjs.org/docs/app/guides/environment-variables#bundling-environment-variables-for-the-browser).
