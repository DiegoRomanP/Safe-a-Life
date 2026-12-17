FROM node:24.19.0-slim AS base
ENV SCARF_ANALYTICS=false NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false
RUN npm install -g npm@12.0.2
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/mock-api/package.json apps/mock-api/
COPY apps/web/package.json apps/web/
COPY backend/package.json backend/
COPY frontend/package.json frontend/

FROM base AS build
ARG VITE_MAPBOX_TOKEN=
ENV VITE_MAPBOX_TOKEN=${VITE_MAPBOX_TOKEN}
RUN npm ci --include-workspace-root --workspace @save-a-life/frontend
COPY tsconfig.base.json ./
COPY frontend/tsconfig.json frontend/tsconfig.node.json frontend/vite.config.ts frontend/index.html frontend/
COPY frontend/public frontend/public
COPY frontend/src frontend/src
RUN npm run build --workspace @save-a-life/frontend

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
CMD ["nginx", "-g", "daemon off;"]
