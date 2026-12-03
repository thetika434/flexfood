FROM node:22-bookworm-slim

# openssl : requis par le moteur Prisma
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production

# Dépendances d'abord (meilleur cache Docker) ; le schéma est nécessaire à "prisma generate".
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate

COPY src ./src
COPY scripts ./scripts

USER node
EXPOSE 8080

# Variables à définir sur l'hébergeur : DATABASE_URL, JWT_SECRET, ADMIN_LOGIN, ADMIN_PASSWORD.
# Migrations : "npx prisma migrate deploy" (voir README).
CMD ["node", "src/server.js"]
