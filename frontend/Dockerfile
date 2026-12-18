# syntax=docker/dockerfile:1
# Build from the repository root (it needs both frontend/ and nginx/):
#   docker build -f frontend/Dockerfile -t clouddrop-frontend:<tag> .

# ---- Stage 1: build the React app ------------------------------------------------
FROM node:26-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Public build-time settings (compiled into the JS bundle; never secrets).
ARG VITE_USER_QUOTA_BYTES=524288000
ARG VITE_MAX_FILE_SIZE=52428800
ENV VITE_USER_QUOTA_BYTES=$VITE_USER_QUOTA_BYTES \
    VITE_MAX_FILE_SIZE=$VITE_MAX_FILE_SIZE
RUN npm run build

# ---- Stage 2: serve it with Nginx (no Node, no source code, no node_modules) ----------
FROM nginx:1.31-alpine
# Ask the entrypoint to put the container's DNS server(s) into $NGINX_LOCAL_RESOLVERS,
# which the config template uses for runtime resolution of backend names.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
RUN rm -f /usr/share/nginx/html/index.html /usr/share/nginx/html/50x.html
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx/api-unavailable.json /usr/share/nginx/html/errors/api-unavailable.json
EXPOSE 80
