# ---- build: icons from public/icon.gif + the web app ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN node scripts/make-icons.js && node scripts/make-lottie.js && npx vite build

# ---- run ----
FROM node:22-alpine
WORKDIR /app
# More lookup threads: apps that are switched off take seconds to fail DNS, and must not hold up the health checks of the rest
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data UV_THREADPOOL_SIZE=32
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY --from=build /app/dist ./dist
# In-app updates are stored here (a named volume, see compose.radiant.yml)
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
USER node
CMD ["node", "server/launcher.js"]
