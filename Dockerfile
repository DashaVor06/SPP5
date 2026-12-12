# Образ приложения: один GraphQL-сервер (server/) со встроенным SQLite.
FROM node:24-alpine
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY shared shared
COPY server server

ENV NODE_ENV=production LOG_FORMAT=json PORT=4000 DB_PATH=/data/lab5.db
EXPOSE 4000
CMD ["npx", "tsx", "server/src/server.ts"]
