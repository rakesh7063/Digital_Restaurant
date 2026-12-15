FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
FROM base AS build
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci && npm run generate
COPY backend/tsconfig*.json ./
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev --offline --no-audit
FROM base
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./
COPY frontend/staff /frontend/staff
COPY frontend/dining /frontend/dining
USER node
EXPOSE 8080
CMD ["sh","-c","npm run migrate && exec node dist/main.js"]
