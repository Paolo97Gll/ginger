FROM node:26-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")" && pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

FROM nginxinc/nginx-unprivileged:1.30-alpine
USER root
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
# The base image runs as uid 101: hand the paths nginx writes to over to 1000:1000.
RUN mkdir -p /data/tiles \
    && chown -R 1000:1000 /usr/share/nginx/html /var/cache/nginx /etc/nginx/conf.d /data
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=1m --timeout=5s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
