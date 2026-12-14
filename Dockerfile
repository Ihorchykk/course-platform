# syntax=docker/dockerfile:1
# Етап 1: встановлення залежностей, збирання клієнта, вилучення dev-залежностей
FROM node:22-bookworm-slim AS build
# Компілятори потрібні лише на етапі збирання: better-sqlite3 – нативний модуль
# (якщо готова збірка для платформи недоступна, він компілюється з вихідного коду)
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run client:build && npm prune --omit=dev

# Етап 2: мінімальний образ виконання без компіляторів і вихідного коду клієнта
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DB_FILE=/app/data/courses.db \
    DATA_DIR=/app/seed-data \
    LOG_FORMAT=json
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json /app/knexfile.js ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --from=build --chown=node:node /app/seeds ./seeds
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/data/*.json ./seed-data/
COPY --from=build --chown=node:node /app/client/dist ./client/dist
RUN mkdir -p /app/data /app/logs /app/reports && chown node:node /app/data /app/logs /app/reports
# процес у контейнері не виконується від імені root
USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "scripts/healthcheck.js"]
# міграції застосовуються під час запуску; exec передає сигнали процесу Node.js
CMD ["sh", "-c", "node scripts/db.js migrate && exec node src/server.js"]
