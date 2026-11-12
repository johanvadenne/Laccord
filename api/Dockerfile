FROM node:22-alpine AS base
WORKDIR /app

# Prisma a besoin d'OpenSSL pour son moteur de migration et son client : sans
# lui l'image Alpine démarre mais `prisma migrate deploy` échoue.
RUN apk add --no-cache openssl

# Monorepo : on copie les manifests d'abord pour profiter du cache Docker.
COPY package.json package-lock.json ./
COPY api/package.json ./api/package.json
COPY web/package.json ./web/package.json
RUN npm install --workspace=api --include-workspace-root

COPY api ./api
WORKDIR /app/api
RUN npx prisma generate

EXPOSE 3001
CMD ["sh", "-c", "npx prisma migrate deploy && node --import tsx src/index.ts"]
