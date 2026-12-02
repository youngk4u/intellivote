FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* && npm install --global pnpm@9.0.0
WORKDIR /srv/intellivote

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @iv/db generate
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_BASE_URL=/api/guide
RUN pnpm --filter @iv/web build && rm -rf apps/web/.next/cache

FROM base AS beta
COPY --from=build --chown=node:node /srv/intellivote /srv/intellivote
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_BASE_URL=/api/guide NODE_ENV=production IV_PRIVATE_BETA=1 IV_API_HOST=127.0.0.1 \
    IV_API_INTERNAL_URL=http://127.0.0.1:4000 IV_DEV_AUTH=0
USER node
EXPOSE 8080
CMD ["bash", "infra/beta/start.sh"]
