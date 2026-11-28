# Imagem de producao do septower: um processo Node com HTTP + WebSocket /ws no PORT.
# As salas vivem na memoria deste processo: rode UMA instancia.

# 1) build: arena, controle (Vite) e o servidor compilado (dist/main.js, sem tsx).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/avatars/package.json packages/avatars/
COPY apps/server/package.json apps/server/
COPY apps/arena/package.json apps/arena/
COPY apps/controller/package.json apps/controller/
COPY apps/duel/package.json apps/duel/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build -w @septower/server

# 2) deps de runtime: so o que o dist/main.js importa de node_modules (ws e Rapier).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/avatars/package.json packages/avatars/
COPY apps/server/package.json apps/server/
COPY apps/arena/package.json apps/arena/
COPY apps/controller/package.json apps/controller/
COPY apps/duel/package.json apps/duel/
RUN npm ci --omit=dev --workspace @septower/server --include-workspace-root --no-audit --no-fund

# 3) runtime: usuario sem root, so dist + node_modules de producao.
FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/server/dist ./apps/server/dist
COPY --from=build --chown=node:node /app/apps/arena/dist ./apps/arena/dist
COPY --from=build --chown=node:node /app/apps/controller/dist ./apps/controller/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/server/dist/main.js"]
