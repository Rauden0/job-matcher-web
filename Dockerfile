FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No dependency needs an install script; not running them keeps a compromised package from
# executing code in the build.
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY . .
RUN npm run build

# nginx as uid 101, listening on 8080; the master process never runs as root.
FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6
# nginx renders templates/*.template with the container's environment on start.
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf nginx/proxy-headers.conf nginx/api-proxy.conf /etc/nginx/snippets/
# Runs before the templates are rendered: refuses values that would break the config.
COPY nginx/05-check-env.sh /docker-entrypoint.d/
COPY --from=build /app/dist /usr/share/nginx/html
# EDGE_PROXY_IP: no TLS proxy in front unless the deployment names one. Only the health check
# connects from 127.0.0.1, so no client can set its own address.
ENV API_UPSTREAM=http://job-matcher-api:8000 \
    EDGE_PROXY_IP=127.0.0.1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
