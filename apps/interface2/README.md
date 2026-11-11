# @software/landing

Marketing site for Mizan (working name), built with Astro. French at `/`, Arabic at `/ar/`, English at `/en/`.

## Where it lives

```
<repo root>/
  apps/
    landing/        ← this folder
  packages/
    db/
    infra/
```

Add `apps/*` to the root workspaces (`"workspaces": ["apps/*", "packages/*"]` in package.json, or `pnpm-workspace.yaml`), then install from the root. The root lockfile replaces this folder's own.

## Commands (from the repo root)

```
npm run dev   -w @software/landing     # http://localhost:4321
npm run build -w @software/landing     # type-check, then build to apps/landing/dist
```

With pnpm: `pnpm --filter @software/landing dev`.

## Deploy (Cloud Run)

```
npm run build -w @software/landing
docker build -t europe-west1-docker.pkg.dev/<project>/web/landing apps/landing
docker push europe-west1-docker.pkg.dev/<project>/web/landing
gcloud run deploy landing --image europe-west1-docker.pkg.dev/<project>/web/landing \
  --region europe-west1 --allow-unauthenticated --port 8080
```

## Before going live

- `site` in `astro.config.mjs` is `https://example.com`: set the real domain (canonical links and sitemap use it).
- `PUBLIC_WAITLIST_URL` is unset, so the form only shows a demo notice. Point it at the API's waitlist endpoint at build time.
- "Mizan" and the logo are a working name.
