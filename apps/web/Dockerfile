# Build từ gốc repo: docker build -f apps/web/Dockerfile -t apc-portal-web .
FROM node:22-alpine AS build
RUN npm install -g pnpm@10.22.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @apc/web
COPY apps/web apps/web
RUN pnpm --filter @apc/web build

FROM nginx:stable-alpine
RUN apk upgrade --no-cache
COPY apps/web/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --retries=6 CMD wget -qO /dev/null http://127.0.0.1:8080/ || exit 1
ENTRYPOINT []
CMD ["nginx", "-g", "daemon off;"]
