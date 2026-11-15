FROM node:22-alpine AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch --frozen-lockfile
COPY . .
ARG NEXT_PUBLIC_API_BASE_URL
RUN pnpm install --offline --frozen-lockfile \
    && pnpm --filter @software/web... build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=8080 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone/ ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static/ ./apps/web/.next/static/
COPY --from=build --chown=node:node /repo/apps/web/public/ ./apps/web/public/
USER node
EXPOSE 8080
CMD ["node", "apps/web/server.js"]
