import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The calendar reads a local database that changes after each update job.
  cacheComponents: false,
  // Docker 镜像用 standalone 输出：只带运行需要的文件，镜像更小。
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  // Next dev blocks /_next/hmr from any host not listed here. When the page is opened
  // as 127.0.0.1 the blocked socket stopped React from hydrating, so buttons did nothing.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
