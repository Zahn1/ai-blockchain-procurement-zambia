# Back end (Express + Prisma + Fabric Gateway). Built and started by infra/docker-compose.yml (profile "app").
# The Fabric crypto material and the data folder (master key, stand-in records) are mounted, never copied in.
FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# prisma (a dev dependency) is needed at start for "migrate deploy"
RUN npm ci --no-audit --no-fund
COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src
COPY public ./public
ENV NODE_ENV=production PORT=3000 FABRIC_NETWORK_DIR=/fabric DATA_DIR=/app/data
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && exec node src/server.js"]
