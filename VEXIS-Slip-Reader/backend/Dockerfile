# syntax=docker/dockerfile:1
# VEXIS — single-container deployment (API + built web console)
# Build context is the project root.
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM node:22-bookworm-slim AS build
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json* ./backend/
COPY database ./database
RUN cd backend && npm ci --no-audit --no-fund

COPY backend ./backend
RUN cd backend && npx prisma generate --schema ../database/schema.prisma \
    && npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/backend/node_modules ./backend/node_modules
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/backend/package.json ./backend/package.json
COPY --from=build /app/backend/scripts ./backend/scripts
COPY --from=web /web/dist /app/frontend-dist
COPY database ./database

WORKDIR /app/backend
RUN node scripts/fetch-ocr-data.mjs /app/backend/ocr-data || true

ENV UPLOAD_DIR=/app/backend/uploads \
    OCR_LANG_PATH=/app/backend/ocr-data \
    OCR_CACHE_DIR=/app/backend/.ocr-cache \
    SERVE_FRONTEND_DIR=/app/frontend-dist

RUN mkdir -p /app/backend/uploads /app/backend/.ocr-cache /app/backend/ocr-data \
    && chown -R node:node /app/backend/uploads /app/backend/.ocr-cache /app/backend/ocr-data

USER node
EXPOSE 4000

# Apply pending migrations (never resets data) then start the API (which also serves the SPA).
CMD ["sh", "-c", "npx prisma migrate deploy --schema ../database/schema.prisma && node dist/index.js"]
