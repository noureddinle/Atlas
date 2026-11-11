# Build with the repository root as context.
FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages/ ./packages/
RUN pnpm install --offline --frozen-lockfile \
    && pnpm --filter @software/db... build \
    && pnpm --filter @software/db deploy --prod --legacy /out

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/ ./
USER node
CMD ["node", "dist/cli/migrate-job.js"]
