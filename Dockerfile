# syntax=docker/dockerfile:1
# Debian (glibc): @node-rs/argon2 ve sharp için hazır ikili dosyalar sorunsuz çalışır.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# migrate/seed/içe aktarma betikleri için tam node_modules (tsx dahil) + kaynak
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY soul ./soul
COPY docs ./docs
COPY src/lib ./src/lib
COPY docker/entrypoint.sh ./docker/entrypoint.sh
# Standalone sunucu + statik dosyalar
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN chmod +x docker/entrypoint.sh
EXPOSE 3000
ENTRYPOINT ["./docker/entrypoint.sh"]
CMD ["node", "server.js"]
