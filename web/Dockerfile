FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY api/package.json ./api/package.json
COPY web/package.json ./web/package.json
# Le web dépend du contrat partagé @laccord/api (types + schémas Zod) : on
# installe tout le workspace pour que le lien npm workspaces fonctionne.
RUN npm install --include-workspace-root

COPY api ./api
COPY web ./web
WORKDIR /app/web
RUN npx vite build

EXPOSE 3000
CMD ["node", "build/index.js"]
