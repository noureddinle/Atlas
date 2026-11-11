# Static site image for Cloud Run. Build first (the root workspace owns the lockfile):
#   npm run build -w @software/landing      (or: pnpm --filter @software/landing build)
#   docker build -t landing apps/landing
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist/ /usr/share/nginx/html/
EXPOSE 8080
