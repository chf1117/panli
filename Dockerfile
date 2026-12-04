# syntax=docker/dockerfile:1
# 盘历：网站和定时任务跑在同一个容器、同一个进程里。
# 基础镜像用 Debian slim（glibc），因为 better-sqlite3 是原生模块，官方有现成的预编译包；
# 万一没有匹配的预编译包，下面第一阶段装了编译工具，会自动现场编译。

FROM node:24-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=4317 \
    DATA_DIR=/app/data \
    TZ=Asia/Shanghai \
    PANLI_SCHEDULER=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends tzdata ca-certificates poppler-utils \
  && rm -rf /var/lib/apt/lists/*
# standalone 输出自带需要的 node_modules（含 better-sqlite3 的原生文件）
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 4317
VOLUME ["/app/data"]
HEALTHCHECK --interval=60s --timeout=10s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4317/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
