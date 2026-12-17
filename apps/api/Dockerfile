# Build từ gốc repo: docker build -f apps/api/Dockerfile -t apc-portal-api .
FROM node:22-alpine AS build
RUN apk add --no-cache openssl && npm install -g pnpm@10.22.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/src/db/schema.prisma apps/api/src/db/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @apc/api
COPY apps/api apps/api
RUN pnpm --filter @apc/api build
# Bản chỉ có dependency production. Lệnh `migrate diff` chỉ để tải sẵn schema engine vào image: lúc chạy
# container không có quyền ghi và không phụ thuộc mạng ngoài.
RUN pnpm --filter @apc/api deploy --prod --legacy /out \
  && cp -r apps/api/dist /out/dist \
  && cd /out && node_modules/.bin/prisma migrate diff --from-empty --to-schema-datamodel src/db/schema.prisma --script > /dev/null

FROM node:22-alpine
# npm/yarn/corepack không dùng lúc chạy; bỏ đi để giảm bề mặt tấn công.
RUN apk upgrade --no-cache && apk add --no-cache openssl \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=3000
WORKDIR /app
COPY --from=build /out/package.json /out/prisma.config.ts ./
COPY --from=build /out/node_modules node_modules
COPY --from=build /out/dist dist
COPY --from=build /out/src/db/schema.prisma src/db/
COPY --from=build /out/src/db/migrations src/db/migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Lệnh khác dùng cùng image: `node_modules/.bin/prisma migrate deploy`, `node dist/db/seed.js`, `node dist/scripts/bootstrap.js`.
CMD ["node", "dist/server.js"]
