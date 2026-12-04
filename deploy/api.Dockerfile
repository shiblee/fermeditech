# API image. Build from the repository root:  docker build -f deploy/api.Dockerfile -t fermeditech-api .
# The same image runs the API, database migrations and the seed (see deploy/compose.yml).
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 STORAGE_DIR=/data/storage
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace @fermeditech/api --omit=dev --no-audit --no-fund && npm cache clean --force
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /app/apps/api
# prisma.config.ts reads DATABASE_URL; generating the client does not connect to it.
RUN DATABASE_URL=postgresql://build@localhost/build npx prisma generate --no-hints \
 && mkdir -p /data/storage && chown -R node:node /data
USER node
VOLUME /data/storage
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "src/server.ts"]
